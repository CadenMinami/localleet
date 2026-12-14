"""Serves the built web app (web/dist) so the phone can load and install it from the Mac.

Any path that isn't a real file gets index.html, because the app picks its screen
itself. Paths under /api never do: a wrong API address should be a clear 404.
"""
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, PlainTextResponse, Response

# These must be re-checked on every visit, or a phone could keep an old version forever.
NEVER_CACHE = {"index.html", "sw.js", "registerSW.js", "manifest.webmanifest"}


def static_router(dist: Path) -> APIRouter:
    router = APIRouter()
    root = dist.resolve()

    @router.get("/{path:path}", include_in_schema=False)
    def serve(path: str) -> Response:
        if path == "api" or path.startswith("api/"):
            raise HTTPException(status_code=404)
        index = root / "index.html"
        if not index.is_file():
            return PlainTextResponse("The app hasn't been built yet. Run `make build` on the Mac.", status_code=503)
        target = (root / path).resolve()
        if not target.is_relative_to(root) or not target.is_file():
            target = index
        headers = {"Cache-Control": "no-cache"} if target.name in NEVER_CACHE else None
        return FileResponse(target, headers=headers)

    return router
