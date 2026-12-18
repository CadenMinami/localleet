"""Interviewer replies: answering clarifying questions and asking an edge-case follow-up."""
import asyncio
from collections.abc import AsyncIterator, Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from leetlocal_server.app import create_app
from leetlocal_server.config import Settings
from leetlocal_server.hints.provider import ChatMessage, HintUnavailable
from leetlocal_server.interview import routes
from leetlocal_server.interview.turn import (
    INTERVIEWER_RULES,
    TurnRequest,
    build_turn_messages,
    clean_turn_reply,
)

DECLINE = "I'd rather hear how you'd approach it. Talk me through your thinking."
EDGE_FALLBACK = "What happens with an empty input?"

BODY: dict[str, Any] = {
    "mode": "answer",
    "title": "Two Sum",
    "statement": "Return indices of the two numbers that add up to target.",
    "constraints": ["2 <= nums.length <= 10^4", "Only one valid answer exists."],
    "code": "class Solution:\n    pass",
    "transcript": [],
    "question": "Can the array have negative numbers?",
}


class FakeProvider:
    def __init__(self, chunks: list[str]) -> None:
        self.chunks = chunks
        self.seen: list[list[ChatMessage]] = []

    async def stream(self, messages: list[ChatMessage]) -> AsyncIterator[str]:
        self.seen.append(messages)
        for c in self.chunks:
            yield c


class FailingProvider:
    async def stream(self, messages: list[ChatMessage]) -> AsyncIterator[str]:
        raise HintUnavailable("connection refused")
        yield ""  # pragma: no cover - makes this an async generator


class HangingProvider:
    """A model that never finishes its reply."""

    async def stream(self, messages: list[ChatMessage]) -> AsyncIterator[str]:
        await asyncio.sleep(10)
        yield "too late"


def client_with(provider: object, tmp_path: Path) -> Iterator[TestClient]:
    app = create_app(Settings(db_path=tmp_path / "t.db", web_dist=tmp_path / "dist"), hint_provider=provider)
    with TestClient(app) as c:
        yield c


def post_turn(provider: object, tmp_path: Path, **overrides: Any) -> Any:
    for c in client_with(provider, tmp_path):
        return c.post("/api/interview/turn", json={**BODY, **overrides})


def line(i: int, who: str = "you") -> dict[str, Any]:
    return {"at": float(i), "who": who, "text": f"line number {i:02d}"}


def test_messages_hold_rules_constraints_question_and_last_12_lines() -> None:
    transcript = [line(i, "you" if i % 2 else "interviewer") for i in range(20)]
    msgs = build_turn_messages(TurnRequest(**{**BODY, "transcript": transcript}))
    assert [m["role"] for m in msgs] == ["system", "user"]
    assert msgs[0]["content"] == INTERVIEWER_RULES
    assert "never give the approach" in INTERVIEWER_RULES
    user = msgs[1]["content"]
    assert "Two Sum" in user and BODY["statement"] in user
    for c in BODY["constraints"]:
        assert c in user
    assert 'The candidate just said: "Can the array have negative numbers?"' in user
    assert "reply with exactly PASS" in user
    # Only the last 12 lines (8..19) are included, labelled by speaker.
    for i in range(8):
        assert f"line number {i:02d}" not in user
    for i in range(8, 20):
        assert f"line number {i:02d}" in user
    assert "You: line number 19" in user and "Interviewer: line number 18" in user


def test_edge_case_messages_ask_for_an_edge_case() -> None:
    msgs = build_turn_messages(TurnRequest(**{**BODY, "mode": "edge_case", "question": None}))
    user = msgs[1]["content"]
    assert "They say they're done." in user and "Don't say whether the code handles it." in user
    assert "The candidate just said" not in user


def test_code_is_cut_to_8000_chars() -> None:
    msgs = build_turn_messages(TurnRequest(**{**BODY, "code": "a" * 20_000}))
    assert "a" * 8000 in msgs[1]["content"] and "a" * 8001 not in msgs[1]["content"]


@pytest.mark.parametrize("question", [None, "", "   "])
def test_answer_needs_a_question(tmp_path: Path, question: str | None) -> None:
    r = post_turn(FakeProvider(["Yes."]), tmp_path, question=question)
    assert r.status_code == 422


def test_pass_becomes_empty() -> None:
    assert clean_turn_reply("PASS", "answer") == ""
    assert clean_turn_reply("  pass. \n", "answer") == ""
    assert clean_turn_reply("`PASS`", "answer") == ""


def test_code_reply_is_declined_in_answer_mode() -> None:
    assert clean_turn_reply("Sure:\ndef two_sum(nums, target):\n    return []", "answer") == DECLINE


def test_code_reply_falls_back_in_edge_case_mode() -> None:
    assert clean_turn_reply("for i in range(len(nums)):\n    pass", "edge_case") == EDGE_FALLBACK


def test_reply_is_tidied_and_capped() -> None:
    assert clean_turn_reply("  Yes,   they\ncan be `negative`.  ", "answer") == "Yes, they can be negative."
    long = ("This is a sentence. " * 30).strip()
    out = clean_turn_reply(long, "answer")
    assert len(out) <= 300 and out.endswith(".")


def test_route_returns_text(tmp_path: Path) -> None:
    provider = FakeProvider(["Yes, ", "they can be negative."])
    r = post_turn(provider, tmp_path)
    assert r.status_code == 200
    assert r.json() == {"text": "Yes, they can be negative."}
    assert provider.seen and provider.seen[0][0]["content"] == INTERVIEWER_RULES


def test_route_pass_is_empty_text(tmp_path: Path) -> None:
    r = post_turn(FakeProvider(["PASS"]), tmp_path)
    assert r.status_code == 200 and r.json() == {"text": ""}


def test_unreachable_model_is_503(tmp_path: Path) -> None:
    r = post_turn(FailingProvider(), tmp_path)
    assert r.status_code == 503 and r.json() == {"error": "interview_model_unreachable"}


def test_slow_model_is_503(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(routes, "TURN_TIMEOUT", 0.05)
    r = post_turn(HangingProvider(), tmp_path)
    assert r.status_code == 503 and r.json() == {"error": "interview_model_unreachable"}
