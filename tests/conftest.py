"""Shared test helpers for the server."""
import uuid
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from leetlocal_server.app import create_app
from leetlocal_server.config import Settings


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(db_path=tmp_path / "test.db", web_dist=tmp_path / "dist")


@pytest.fixture
def client(settings: Settings) -> Iterator[TestClient]:
    with TestClient(create_app(settings)) as c:
        yield c


def attempt(slug: str, device: str = "laptop", **overrides: Any) -> dict[str, Any]:
    record = {"id": str(uuid.uuid4()), "problemSlug": slug, "deviceId": device,
              "createdAt": "2026-12-13T18:00:00.000Z", "localDay": "2026-12-13", "kind": "solve",
              "passed": True, "rating": "easy", "maxHintLevel": 0, "code": "class Solution: pass", "dueDay": None}
    return {**record, **overrides}


def kv(key: str, value: Any, updated_at: str) -> dict[str, Any]:
    return {"key": key, "value": value, "updatedAt": updated_at}


def body(device: str, cursor: int, attempts: list[dict[str, Any]], kvs: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    return {"deviceId": device, "cursor": cursor, "attempts": attempts, "kv": kvs or []}
