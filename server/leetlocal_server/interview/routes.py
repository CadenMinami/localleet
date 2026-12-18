"""The /api/interview routes. For now: whether speech works, and turning audio into text."""
import asyncio

import numpy as np
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from leetlocal_server.interview.stt import Transcriber, drop_hallucination

router = APIRouter()

# 30 seconds of 16 kHz mono audio. Longer clips are refused.
MAX_SAMPLES = 480_000
# Each float32 sample is 4 bytes.
BYTES_PER_SAMPLE = 4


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
    text = await asyncio.to_thread(transcriber.transcribe, audio)
    return {"text": drop_hallucination(text)}
