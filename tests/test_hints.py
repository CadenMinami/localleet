"""Hints: the prompt carries the user's attempt, the route streams, and failures are reported plainly."""
import json
from collections.abc import AsyncIterator, Iterator
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from leetlocal_server.app import create_app
from leetlocal_server.config import Settings
from leetlocal_server.hints.ollama import OllamaProvider
from leetlocal_server.hints.prompt import (
    LEVEL_INSTRUCTIONS,
    SYSTEM_RULES,
    HintRequest,
    build_messages,
)
from leetlocal_server.hints.provider import ChatMessage, HintUnavailable


def req(**overrides: Any) -> HintRequest:
    fields: dict[str, Any] = {"title": "Two Sum", "statement": "Find two indices.", "code": "",
                              "failingTest": None, "level": 1, "question": None, "history": []}
    return HintRequest(**{**fields, **overrides})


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


def client_with(provider: object, tmp_path: Any) -> Iterator[TestClient]:
    app = create_app(Settings(db_path=tmp_path / "t.db", web_dist=tmp_path / "dist"), hint_provider=provider)
    with TestClient(app) as c:
        yield c


def test_prompt_carries_statement_code_failing_test_and_level() -> None:
    msgs = build_messages(req(level=2, code="def x(): pass", failingTest="input [3,3]"))
    text = " ".join(m["content"] for m in msgs)
    assert "def x(): pass" in text and "input [3,3]" in text and "approach in words" in text
    assert msgs[0]["role"] == "system" and "never write Python that solves" in msgs[0]["content"]


def test_each_level_asks_for_its_own_kind_of_hint() -> None:
    last = lambda level: build_messages(req(level=level))[-1]["content"]
    assert "one or two sentences" in last(1) and "approach in words" in last(2) and "numbered pseudocode" in last(3)


def test_outline_asks_for_fenced_pseudocode() -> None:
    outline = LEVEL_INSTRUCTIONS[3]
    assert "fenced" in outline and "pseudocode" in outline and "not Python" in outline
    assert "Do not use code blocks, except for pseudocode when you are asked for an outline" in SYSTEM_RULES


def test_free_question_and_history_are_kept_in_order() -> None:
    history: list[ChatMessage] = [{"role": "user", "content": "first"}, {"role": "assistant", "content": "reply"}]
    msgs = build_messages(req(level=None, question="why is this slow?", history=history))
    assert [m["content"] for m in msgs[1:3]] == ["first", "reply"]
    assert "why is this slow?" in msgs[-1]["content"] and msgs[-1]["role"] == "user"


def test_request_schema_has_no_solution_field() -> None:
    assert "solution" not in HintRequest.model_fields


def test_request_needs_a_level_or_a_question() -> None:
    with pytest.raises(ValueError):
        req(level=None, question=None)


def test_hint_route_streams_chunks(tmp_path: Any) -> None:
    for c in client_with(FakeProvider(["Think ", "about ", "a map."]), tmp_path):
        r = c.post("/api/hint", json=req().model_dump())
        assert r.status_code == 200 and r.text == "Think about a map."


def test_hint_route_returns_503_when_model_unreachable(tmp_path: Any) -> None:
    for c in client_with(FailingProvider(), tmp_path):
        r = c.post("/api/hint", json=req().model_dump())
        assert r.status_code == 503 and r.json() == {"error": "hint_model_unreachable"}


def test_hint_model_name_is_reported(tmp_path: Any) -> None:
    for c in client_with(FakeProvider([]), tmp_path):
        assert c.get("/api/hint/model").json() == {"model": "gemma4:26b"}


def _ollama(handler: Any) -> OllamaProvider:
    return OllamaProvider("http://ollama.test", "m", transport=httpx.MockTransport(handler))


async def test_ollama_provider_reads_streamed_lines_and_turns_thinking_off() -> None:
    sent: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append(json.loads(request.content))
        lines = [{"message": {"role": "assistant", "content": "Hi"}, "done": False},
                 {"message": {"role": "assistant", "content": " there"}, "done": True}]
        return httpx.Response(200, content="\n".join(json.dumps(x) for x in lines) + "\n")

    chunks = [c async for c in _ollama(handler).stream([{"role": "user", "content": "q"}])]
    assert chunks == ["Hi", " there"]
    assert sent[0]["model"] == "m" and sent[0]["stream"] is True and sent[0]["think"] is False


async def test_ollama_provider_unreachable_or_missing_model_raises_hint_unavailable() -> None:
    def refused(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused")

    with pytest.raises(HintUnavailable):
        [c async for c in _ollama(refused).stream([])]
    with pytest.raises(HintUnavailable):
        [c async for c in _ollama(lambda r: httpx.Response(404, json={"error": "model not found"})).stream([])]


async def test_ollama_provider_bad_json_line_raises_hint_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        good = json.dumps({"message": {"role": "assistant", "content": "Hi"}, "done": False})
        return httpx.Response(200, content=good + "\n{not json\n")

    with pytest.raises(HintUnavailable):
        [c async for c in _ollama(handler).stream([])]
