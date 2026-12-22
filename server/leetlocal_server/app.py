"""Builds the server: sync, hints, the phone reminder, and (once built) the web app itself.

Run on the Mac with `make serve`.
"""
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import date

from fastapi import FastAPI

from leetlocal_server import reminder, sync
from leetlocal_server.config import Settings
from leetlocal_server.hints import routes as hint_routes
from leetlocal_server.hints.ollama import OllamaProvider
from leetlocal_server.hints.provider import HintProvider
from leetlocal_server.interview import routes as interview_routes
from leetlocal_server.interview.stt import Transcriber, WhisperTranscriber
from leetlocal_server.static import static_router
from leetlocal_server.storage import Store


def create_app(
    settings: Settings,
    hint_provider: HintProvider | None = None,
    transcriber: Transcriber | None = None,
) -> FastAPI:
    """hint_provider defaults to Ollama and transcriber to Whisper; tests pass fakes."""
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.store = Store(settings.db_path)
        yield
        app.state.store.close()

    app = FastAPI(title="leetlocal", lifespan=lifespan)
    app.state.settings = settings
    # The Mac's own calendar day. A function, so tests can pin it to a known date.
    app.state.today = date.today
    app.state.hint_provider = hint_provider or OllamaProvider(settings.ollama_url, settings.hint_model)
    app.state.transcriber = transcriber or WhisperTranscriber()

    @app.get("/api/health")
    def health() -> dict[str, bool]:
        return {"ok": True}

    app.include_router(sync.router)
    app.include_router(hint_routes.router)
    app.include_router(interview_routes.router)
    app.include_router(reminder.router)
    # Last, so it only answers paths the API didn't claim.
    app.include_router(static_router(settings.web_dist))
    return app


def create_default_app() -> FastAPI:
    """Entry point for `make serve`: settings come from LEETLOCAL_* environment variables."""
    return create_app(Settings())
