"""The /api/sync route: a device sends what it has that the Mac may not, and gets back what it's missing."""
from typing import Any, Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict

from leetlocal_server.storage import Store


class Attempt(BaseModel):
    """One submitted try at a problem. Never edited after it's made."""

    model_config = ConfigDict(extra="forbid")

    id: str
    problemSlug: str
    deviceId: str
    createdAt: str
    localDay: str
    kind: Literal["solve", "import"]
    passed: bool
    rating: Literal["failed", "shaky", "easy"] | None
    maxHintLevel: Literal[0, 1, 2, 3]
    code: str
    dueDay: str | None


class KvRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str
    value: Any
    updatedAt: str


class SyncRequest(BaseModel):
    deviceId: str
    cursor: int
    attempts: list[Attempt]
    kv: list[KvRecord]


class SyncResponse(BaseModel):
    cursor: int
    attempts: list[Attempt]
    kv: list[KvRecord]


router = APIRouter()


@router.post("/api/sync")
def sync(req: SyncRequest, request: Request) -> SyncResponse:
    store: Store = request.app.state.store
    store.apply([a.model_dump() for a in req.attempts], [r.model_dump() for r in req.kv])
    attempts, kv, cursor = store.changes_since(req.cursor)
    return SyncResponse(cursor=cursor, attempts=attempts, kv=kv)  # type: ignore[arg-type]
