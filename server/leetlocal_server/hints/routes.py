"""The /api/hint and /api/run-note routes."""
import asyncio
from collections.abc import AsyncIterator

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse

from leetlocal_server.hints.prompt import HintRequest, build_messages
from leetlocal_server.hints.provider import HintProvider, HintUnavailable
from leetlocal_server.hints.run_note import (
    RunNoteRequest,
    build_run_note_messages,
    parse_reply,
)

router = APIRouter()

# Seconds to wait for a whole run note before giving up, so a stuck model can't hold the request open.
RUN_NOTE_TIMEOUT: float = 60


@router.get("/api/hint/model")
def hint_model(request: Request) -> dict[str, str]:
    return {"model": request.app.state.settings.hint_model}


@router.post("/api/hint")
async def hint(req: HintRequest, request: Request) -> Response:
    provider: HintProvider = request.app.state.hint_provider
    chunks = provider.stream(build_messages(req)).__aiter__()
    # Wait for the first piece before answering, so an unreachable model becomes a clear 503
    # instead of a stream that starts and then breaks.
    try:
        first = await chunks.__anext__()
    except StopAsyncIteration:
        first = ""
    except HintUnavailable:
        return JSONResponse({"error": "hint_model_unreachable"}, status_code=503)

    async def rest() -> AsyncIterator[str]:
        yield first
        try:
            async for piece in chunks:
                yield piece
        except HintUnavailable:
            yield "\n\n(The hint model stopped responding.)"

    return StreamingResponse(rest(), media_type="text/plain; charset=utf-8")


@router.post("/api/run-note", response_model=None)
async def run_note(req: RunNoteRequest, request: Request) -> dict[str, str] | JSONResponse:
    provider: HintProvider = request.app.state.hint_provider
    # The note is short, so wait for the whole reply. If the model can't be reached
    # at any point, or takes too long, answer 503 and let the app keep its own note.
    async def collect() -> str:
        return "".join([piece async for piece in provider.stream(build_run_note_messages(req))])

    try:
        reply = await asyncio.wait_for(collect(), RUN_NOTE_TIMEOUT)
    except (HintUnavailable, TimeoutError):
        return JSONResponse({"error": "hint_model_unreachable"}, status_code=503)
    note, tag = parse_reply(reply)
    return {"note": note, "tag": tag}
