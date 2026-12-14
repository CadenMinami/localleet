"""The /api/hint routes."""
from collections.abc import AsyncIterator

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse

from leetlocal_server.hints.prompt import HintRequest, build_messages
from leetlocal_server.hints.provider import HintProvider, HintUnavailable

router = APIRouter()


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
