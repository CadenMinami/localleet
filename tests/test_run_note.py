"""Run notes: after a failed run the model names the thinking mistake and tags it."""
import asyncio
from collections.abc import AsyncIterator, Iterator
from typing import Any

from fastapi.testclient import TestClient

from leetlocal_server.app import create_app
from leetlocal_server.config import Settings
from leetlocal_server.hints import routes
from leetlocal_server.hints.prompt import SYSTEM_RULES
from leetlocal_server.hints.provider import ChatMessage, HintUnavailable
from leetlocal_server.hints.run_note import (
    CODE_CAP,
    NOTE_CAP,
    RunNoteRequest,
    build_run_note_messages,
    parse_reply,
)

BODY: dict[str, Any] = {"title": "Two Sum", "statement": "Find two indices.", "code": "def f(): pass",
                        "failingTest": "input [3,3]", "error": "expected [0,1] got None"}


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


class DropsMidwayProvider:
    async def stream(self, messages: list[ChatMessage]) -> AsyncIterator[str]:
        yield "You returned "
        raise HintUnavailable("stream broke")


def client_with(provider: object, tmp_path: Any) -> Iterator[TestClient]:
    app = create_app(Settings(db_path=tmp_path / "t.db", web_dist=tmp_path / "dist"), hint_provider=provider)
    with TestClient(app) as c:
        yield c


def post_note(provider: object, tmp_path: Any, **overrides: Any) -> Any:
    for c in client_with(provider, tmp_path):
        return c.post("/api/run-note", json={**BODY, **overrides})


def test_run_note_returns_note_and_tag(tmp_path: Any) -> None:
    reply = "You returned inside the loop, so only the first pair was checked.\nTAG: pattern"
    r = post_note(FakeProvider([reply[:20], reply[20:]]), tmp_path)
    assert r.status_code == 200
    assert r.json() == {"note": "You returned inside the loop, so only the first pair was checked.", "tag": "pattern"}


def test_unknown_tag_becomes_other() -> None:
    assert parse_reply("Something went wrong.\nTAG: banana") == ("Something went wrong.", "other")


def test_missing_tag_becomes_other() -> None:
    assert parse_reply("You forgot the empty list.") == ("You forgot the empty list.", "other")


def test_tag_line_is_read_loosely() -> None:
    assert parse_reply("Off by one at the end.\n  `tag:  Off-By-One` \n") == ("Off by one at the end.", "off-by-one")
    assert parse_reply("Too slow.\n**TAG: too-slow**") == ("Too slow.", "too-slow")


def test_note_capped_at_300_chars() -> None:
    note, tag = parse_reply("x" * 500 + "\nTAG: syntax")
    assert len(note) <= NOTE_CAP == 300 and tag == "syntax"


def test_unreachable_model_is_503(tmp_path: Any) -> None:
    r = post_note(FailingProvider(), tmp_path)
    assert r.status_code == 503 and r.json() == {"error": "hint_model_unreachable"}


def test_model_dropping_midway_is_503(tmp_path: Any) -> None:
    r = post_note(DropsMidwayProvider(), tmp_path)
    assert r.status_code == 503 and r.json() == {"error": "hint_model_unreachable"}


def test_prompt_never_includes_reference_solution() -> None:
    assert "solution" not in RunNoteRequest.model_fields
    msgs = build_run_note_messages(RunNoteRequest(**BODY))
    assert msgs[0]["role"] == "system" and SYSTEM_RULES in msgs[0]["content"]
    assert "never write Python that solves" in msgs[0]["content"]
    assert [m["role"] for m in msgs] == ["system", "user"]
    user = msgs[1]["content"]
    for value in BODY.values():
        assert value in user
    assert "TAG: " in user and "pattern, edge-case, off-by-one, too-slow, syntax, other" in user


def test_prompt_includes_previous_code_when_given() -> None:
    without = build_run_note_messages(RunNoteRequest(**BODY))[1]["content"]
    assert "previous" not in without.split("Name the one main mistake")[0].lower()
    given = build_run_note_messages(RunNoteRequest(**BODY, previousCode="def old(): return 1"))[1]["content"]
    assert "def old(): return 1" in given


def test_prompt_mentions_how_many_tests_failed() -> None:
    one = build_run_note_messages(RunNoteRequest(**BODY))[1]["content"]
    many = build_run_note_messages(RunNoteRequest(**BODY, failedCount=4))[1]["content"]
    assert "4 tests failed" in many and "tests failed" not in one


def test_long_code_is_truncated_to_8000(tmp_path: Any) -> None:
    provider = FakeProvider(["Note.\nTAG: other"])
    r = post_note(provider, tmp_path, code="a" * 20_000, previousCode="b" * 20_000,
                  error="e" * 5_000, failingTest="t" * 5_000)
    assert r.status_code == 200
    req = RunNoteRequest(**{**BODY, "code": "a" * 20_000, "error": "e" * 5_000, "failingTest": "t" * 5_000})
    assert len(req.code) == CODE_CAP == 8000 and len(req.error or "") == 1000 and len(req.failingTest or "") == 1000
    user = provider.seen[0][1]["content"]
    assert "a" * 8000 in user and "a" * 8001 not in user and "b" * 8001 not in user
    assert "e" * 1000 in user and "e" * 1001 not in user


def test_long_reply_is_cut_at_a_sentence_end() -> None:
    first = "You return inside the loop, so only the first pair is ever checked against the target value. "
    second = "Keep scanning " + "every remaining number " * 20 + "before you give up."
    note, _ = parse_reply(first + second + "\nTAG: pattern")
    assert note == first.strip()


def test_one_giant_sentence_is_cut_at_a_word_with_ellipsis() -> None:
    giant = "You need to implement logic that actually examines the numbers " * 10
    note, _ = parse_reply(giant + "\nTAG: pattern")
    assert note.endswith("…") and len(note) <= NOTE_CAP
    body = note[:-1]
    assert not body.endswith(" ") and giant.startswith(body) and giant[len(body)] == " "


def test_backticks_are_stripped_and_spaces_collapsed() -> None:
    note, _ = parse_reply("You never look at `nums`,   you return   ```[0, 1]``` every time.\nTAG: pattern")
    assert note == "You never look at nums, you return [0, 1] every time."


def test_prompt_asks_for_short_plain_notes() -> None:
    user = build_run_note_messages(RunNoteRequest(**BODY))[1]["content"]
    assert "under 35 words" in user and "backticks" in user


def test_reply_with_a_fenced_code_block_gives_no_note() -> None:
    reply = "Use a dictionary.\n```python\nseen = {}\nfor i, n in enumerate(nums):\n    pass\n```\nTAG: pattern"
    assert parse_reply(reply) == ("", "pattern")


def test_reply_with_a_function_definition_gives_no_note() -> None:
    reply = "Try this instead:\ndef two_sum(nums, target):\n    return [0, 1]\nTAG: pattern"
    assert parse_reply(reply) == ("", "pattern")


def test_reply_with_a_python_statement_line_gives_no_note() -> None:
    assert parse_reply("Fix the loop:\n    for i in range(len(nums)):\nTAG: off-by-one")[0] == ""
    assert parse_reply("Change the end:\n  return best\nTAG: edge-case")[0] == ""


def test_prose_about_loops_is_kept() -> None:
    reply = "You used a for loop that stops one step early, so the last pair is never checked.\nTAG: off-by-one"
    assert parse_reply(reply) == (
        "You used a for loop that stops one step early, so the last pair is never checked.", "off-by-one")


class SlowProvider:
    async def stream(self, messages: list[ChatMessage]) -> AsyncIterator[str]:
        await asyncio.sleep(5)
        yield "Too late.\nTAG: other"


def test_slow_model_times_out_as_503(tmp_path: Any, monkeypatch: Any) -> None:
    monkeypatch.setattr(routes, "RUN_NOTE_TIMEOUT", 0.05)
    r = post_note(SlowProvider(), tmp_path)
    assert r.status_code == 503 and r.json() == {"error": "hint_model_unreachable"}


def test_run_note_timeout_is_60_seconds() -> None:
    assert routes.RUN_NOTE_TIMEOUT == 60
