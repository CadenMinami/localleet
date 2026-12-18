"""The web app and the server agree on the interview request shapes.

The bodies here are built exactly the way web/src/interview/interviewClient.ts builds its
TurnRequest and GradeRequest (and the InterviewLine / InterviewFacts / InterviewTests types in
web/src/domain/types.ts). If a field is renamed on either side, these tests should fail:
the server would refuse the body, or the key sets below would stop matching.
"""
import json
from collections.abc import AsyncIterator, Iterator
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient
from leetlocal_server.app import create_app
from leetlocal_server.config import REPO_ROOT, Settings
from leetlocal_server.hints.provider import ChatMessage
from leetlocal_server.interview.grade import Facts, GradeRequest
from leetlocal_server.interview.grade import Tests as GradeTests
from leetlocal_server.interview.turn import Line, TurnRequest

# Every field an InterviewLine can carry, including a float `at` and a typed line.
LINES: list[dict[str, Any]] = [
    {"at": 4.25, "who": "interviewer", "text": "Take it away."},
    {"at": 12.5, "who": "you", "text": "Can the array have negative numbers?"},
    {"at": 30.75, "who": "you", "text": "I'll use a hash map.", "typed": True},
]

# Like the web's TurnRequest in 'answer' mode, with every optional field present.
TURN_BODY: dict[str, Any] = {
    "mode": "answer",
    "title": "Two Sum",
    "statement": "Return indices of the two numbers that add up to target.",
    "constraints": ["2 <= nums.length <= 10^4"],
    "code": "class Solution:\n    pass",
    "transcript": LINES,
    "question": "Can the array have negative numbers?",
}

# Like the web's GradeRequest. firstCodeSec is null when no code was typed, ranCode is an int.
GRADE_BODY: dict[str, Any] = {
    "slug": "two-sum",
    "title": "Two Sum",
    "statement": "Return indices of the two numbers that add up to target.",
    "code": "",
    "transcript": LINES,
    "tests": {"passed": 0, "total": 8, "firstFailure": None},
    "facts": {"durationSec": 1500.5, "firstCodeSec": None, "longestSilenceSec": 140.25, "talkShare": 0.4,
              "questionsAsked": 1, "complexityStated": False, "ranCode": 3},
}

CARD = json.dumps({
    "areas": [{"area": a, "score": 2, "reason": "Okay.", "quote": None}
              for a in ("problem_solving", "coding", "communication", "verification")],
    "overall": "leaning_no",
    "nextTime": "Run your code before you finish.",
})


class FakeProvider:
    """Answers every request with one fixed reply."""

    def __init__(self, reply: str) -> None:
        self.reply = reply
        self.seen: list[list[ChatMessage]] = []

    async def stream(self, messages: list[ChatMessage]) -> AsyncIterator[str]:
        self.seen.append(messages)
        yield self.reply


def client_with(provider: object, tmp_path: Path) -> Iterator[TestClient]:
    settings = Settings(db_path=tmp_path / "t.db", web_dist=tmp_path / "dist", problems_dir=REPO_ROOT / "problems")
    with TestClient(create_app(settings, hint_provider=provider)) as c:
        yield c


def test_web_bodies_use_every_server_field_and_nothing_else() -> None:
    # A field the server doesn't know would be silently ignored, so check the names match exactly.
    assert set(TURN_BODY) == set(TurnRequest.model_fields)
    assert set(GRADE_BODY) == set(GradeRequest.model_fields)
    assert set(GRADE_BODY["facts"]) == set(Facts.model_fields)
    assert set(GRADE_BODY["tests"]) == set(GradeTests.model_fields)
    assert set().union(*LINES) == set(Line.model_fields)


def test_turn_accepts_the_web_body(tmp_path: Path) -> None:
    provider = FakeProvider("Yes, they can.")
    for c in client_with(provider, tmp_path):
        r = c.post("/api/interview/turn", json=TURN_BODY)
        assert r.status_code == 200, r.text
        assert r.json() == {"text": "Yes, they can."}
    assert len(provider.seen) == 1


def test_grade_accepts_the_web_body(tmp_path: Path) -> None:
    provider = FakeProvider(CARD)
    for c in client_with(provider, tmp_path):
        r = c.post("/api/interview/grade", json=GRADE_BODY)
        assert r.status_code == 200, r.text
        assert r.json()["overall"] == "leaning_no"
    assert "First code typed: never" in provider.seen[0][1]["content"]
    assert "Times they ran the code: 3" in provider.seen[0][1]["content"]
