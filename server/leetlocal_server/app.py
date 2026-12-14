"""Builds the server: sync, hints, and (once built) the web app itself.

Run on the Mac with `make serve`.
"""
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from leetlocal_server import sync
from leetlocal_server.config import Settings
from leetlocal_server.storage import Store


def create_app(settings: Settings) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.store = Store(settings.db_path)
        yield
        app.state.store.close()

    app = FastAPI(title="leetlocal", lifespan=lifespan)
    app.state.settings = settings

    @app.get("/api/health")
    def health() -> dict[str, bool]:
        return {"ok": True}

    app.include_router(sync.router)
    return app
