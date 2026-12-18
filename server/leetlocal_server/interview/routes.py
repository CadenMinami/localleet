"""The /api/interview routes: whether speech works, turning audio into text, the interviewer's replies and grading."""
import asyncio
import logging
import time

import numpy as np
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from leetlocal_server.hints.provider import ChatMessage, HintProvider, HintUnavailable
from leetlocal_server.interview.grade import (
    GradeRequest,
    build_grade_messages,
    parse_scorecard,
    reference_solution,
)
from leetlocal_server.interview.stt import Transcriber, drop_hallucination
from leetlocal_server.interview.turn import (
    TurnRequest,
    build_turn_messages,
    clean_turn_reply,
)

router = APIRouter()
logger = logging.getLogger(__name__)

# 30 seconds of 16 kHz mono audio. Longer clips are refused.
MAX_SAMPLES = 480_000
# Each float32 sample is 4 bytes.
BYTES_PER_SAMPLE = 4
# Seconds to wait for a whole interviewer reply. A spoken reply that comes later than this is useless.
TURN_TIMEOUT: float = 30
# Seconds allowed for grading in total, across every attempt. A whole scorecard takes the local
# model a while. The browser waits 170 s (web/src/interview/interviewClient.ts), so this must stay
# shorter, or the app would give up while the Mac is still working on a retry.
GRADE_DEADLINE: float = 150
# How many times to ask for a scorecard before giving up on unreadable replies.
GRADE_ATTEMPTS = 2


@router.get("/api/interview/status")
def status(request: Request) -> dict[str, bool | str]:
    transcriber: Transcriber = request.app.state.transcriber
    return {"speech": transcriber.available(), "model": request.app.state.settings.hint_model}


@router.post("/api/interview/transcribe", response_model=None)
async def transcribe(request: Request) -> dict[str, str] | JSONResponse:
    transcriber: Transcriber = request.app.state.transcriber
    body = await request.body()
    # The app sends raw little-endian float32 samples with no file header.
    if not body or len(body) % BYTES_PER_SAMPLE != 0:
        return JSONResponse({"error": "bad_audio"}, status_code=400)
    if len(body) // BYTES_PER_SAMPLE > MAX_SAMPLES:
        return JSONResponse({"error": "audio_too_long"}, status_code=413)
    if not transcriber.available():
        return JSONResponse({"error": "speech_unavailable"}, status_code=503)
    # frombuffer gives a read-only view of the bytes; copy so Whisper gets a normal array.
    audio = np.frombuffer(body, dtype="<f4").copy()
    # Whisper is slow and blocking, so run it off the event loop. The audio lives only in memory.
    # If Whisper itself breaks (no cached model while offline, an MLX error), say so clearly
    # rather than failing with a bare 500. Whisper can raise almost anything, so catch it all here.
    try:
        text = await asyncio.to_thread(transcriber.transcribe, audio)
    except Exception:
        # Log the error itself for whoever runs the Mac. Never the audio or any text from it.
        logger.exception("whisper failed")
        return JSONResponse({"error": "speech_failed"}, status_code=503)
    return {"text": drop_hallucination(text)}


@router.post("/api/interview/turn", response_model=None)
async def turn(req: TurnRequest, request: Request) -> dict[str, str] | JSONResponse:
    provider: HintProvider = request.app.state.hint_provider
    # The reply is a sentence or two, so wait for all of it. An unreachable or slow model is a 503,
    # and the app carries on with the interview without the interviewer's line.
    async def collect() -> str:
        return "".join([piece async for piece in provider.stream(build_turn_messages(req))])

    try:
        reply = await asyncio.wait_for(collect(), TURN_TIMEOUT)
    except (HintUnavailable, TimeoutError):
        return JSONResponse({"error": "interview_model_unreachable"}, status_code=503)
    return {"text": clean_turn_reply(reply, req.mode)}


@router.post("/api/interview/grade", response_model=None)
async def grade(req: GradeRequest, request: Request) -> dict[str, object] | JSONResponse:
    # The reference solution is read here and only sent to the model, never back to the app.
    reference = reference_solution(request.app.state.settings.problems_dir, req.slug)
    if reference is None:
        return JSONResponse({"error": "unknown_problem"}, status_code=404)
    provider: HintProvider = request.app.state.hint_provider
    messages: list[ChatMessage] = build_grade_messages(req, reference)

    async def collect() -> str:
        return "".join([piece async for piece in provider.stream(messages)])

    # Local models sometimes return broken JSON, so ask once more with the same messages.
    # Both attempts share one deadline: a retry only gets the time the first one left over.
    deadline = time.monotonic() + GRADE_DEADLINE
    for _ in range(GRADE_ATTEMPTS):
        remaining = deadline - time.monotonic()
        try:
            if remaining <= 0:
                raise TimeoutError
            reply = await asyncio.wait_for(collect(), remaining)
        except (HintUnavailable, TimeoutError):
            return JSONResponse({"error": "interview_model_unreachable"}, status_code=503)
        card = parse_scorecard(reply, req)
        if card is not None:
            return card.model_dump()
    return JSONResponse({"error": "grade_unreadable"}, status_code=502)
