"""The Mac's master copy of progress, kept in one SQLite file.

Two kinds of record:
- attempts: added once and never changed, keyed by id. Storing the same id again does nothing.
- kv (drafts, notes, due-date overrides, settings): one value per key; the most recent edit wins.

Every stored or changed row gets the next number from one counter ("seq"). A device
remembers the highest number it has seen (its cursor) and next time asks only for
rows after it.
"""
import json
import sqlite3
import threading
from pathlib import Path
from typing import Any

SCHEMA = """
CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY, seq INTEGER NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, updated_at TEXT NOT NULL, seq INTEGER NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS counter (id INTEGER PRIMARY KEY CHECK (id = 1), value INTEGER NOT NULL);
INSERT OR IGNORE INTO counter (id, value) VALUES (1, 0);
"""


class Store:
    def __init__(self, db_path: Path) -> None:
        db_path.parent.mkdir(parents=True, exist_ok=True)
        # Requests arrive on several threads but share this one connection, so every use of
        # it goes through self._lock. Without it, two syncs' transactions get tangled and
        # records are silently lost.
        self._db = sqlite3.connect(db_path, check_same_thread=False, isolation_level=None)
        self._lock = threading.Lock()
        self._db.execute("PRAGMA journal_mode=WAL")
        self._db.executescript(SCHEMA)

    def close(self) -> None:
        self._db.close()

    def _next_seq(self) -> int:
        self._db.execute("UPDATE counter SET value = value + 1 WHERE id = 1")
        return int(self._db.execute("SELECT value FROM counter WHERE id = 1").fetchone()[0])

    def sync(self, attempts: list[dict[str, Any]], kv: list[dict[str, Any]], cursor: int
             ) -> tuple[list[dict[str, Any]], list[dict[str, Any]], int]:
        """Store a device's records, then return everything after its cursor, as one step."""
        with self._lock:
            self._apply(attempts, kv)
            return self._changes_since(cursor)

    def apply(self, attempts: list[dict[str, Any]], kv: list[dict[str, Any]]) -> None:
        with self._lock:
            self._apply(attempts, kv)

    def changes_since(self, cursor: int) -> tuple[list[dict[str, Any]], list[dict[str, Any]], int]:
        with self._lock:
            return self._changes_since(cursor)

    def _apply(self, attempts: list[dict[str, Any]], kv: list[dict[str, Any]]) -> None:
        """Store a device's new records all at once, so a failure part-way stores nothing."""
        with self._transaction():
            for a in attempts:
                exists = self._db.execute("SELECT 1 FROM attempts WHERE id = ?", (a["id"],)).fetchone()
                if not exists:
                    self._db.execute("INSERT INTO attempts (id, seq, body) VALUES (?, ?, ?)",
                                     (a["id"], self._next_seq(), json.dumps(a)))
            for record in kv:
                row = self._db.execute("SELECT updated_at FROM kv WHERE key = ?", (record["key"],)).fetchone()
                if row is None or record["updatedAt"] > row[0]:
                    self._db.execute(
                        "INSERT OR REPLACE INTO kv (key, updated_at, seq, body) VALUES (?, ?, ?, ?)",
                        (record["key"], record["updatedAt"], self._next_seq(), json.dumps(record)))

    def _changes_since(self, cursor: int) -> tuple[list[dict[str, Any]], list[dict[str, Any]], int]:
        attempts = [json.loads(b) for (b,) in self._db.execute(
            "SELECT body FROM attempts WHERE seq > ? ORDER BY seq", (cursor,))]
        kv = [json.loads(b) for (b,) in self._db.execute(
            "SELECT body FROM kv WHERE seq > ? ORDER BY seq", (cursor,))]
        latest = int(self._db.execute("SELECT value FROM counter WHERE id = 1").fetchone()[0])
        return attempts, kv, latest

    def _transaction(self) -> "_Transaction":
        return _Transaction(self._db)


class _Transaction:
    def __init__(self, db: sqlite3.Connection) -> None:
        self._db = db

    def __enter__(self) -> None:
        self._db.execute("BEGIN IMMEDIATE")

    def __exit__(self, exc_type: object, *_: object) -> None:
        self._db.execute("ROLLBACK" if exc_type else "COMMIT")
