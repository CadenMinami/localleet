"""Grading a finished mock interview into a rubric scorecard."""
import asyncio
import json
from collections.abc import AsyncIterator, Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from leetlocal_server.app import create_app
from leetlocal_server.config import REPO_ROOT, Settings
from leetlocal_server.hints.provider import ChatMessage, HintUnavailable
from leetlocal_server.interview import routes
from leetlocal_server.interview.grade import (
    RUBRIC,
    VOICE_RULE,
    GradeRequest,
    build_grade_messages,
    parse_scorecard,
    reference_solution,
)

PROBLEMS = REPO_ROOT / "problems"
# A distinctive line of the two-sum reference solution that must never reach the app.
REFERENCE_LINE = "index_of[n] = i"
SILENT_REASON = "You didn't say anything during the interview."
CODE_REASON = "(Reason removed because it contained code.)"
CODE_NEXT_TIME = "Talk through your approach before you code it."

BODY: dict[str, Any] = {
    "slug": "two-sum",
    "title": "Two Sum",
    "statement": "Return indices of the two numbers that add up to target.",
    "code": "class Solution:\n    def twoSum(self, nums, target):\n        return []",
    "transcript": [
        {"at": 5.0, "who": "interviewer", "text": "Take it away."},
        {"at": 12.0, "who": "you", "text": "Can the array have negative numbers?"},
        {"at": 20.0, "who": "you", "text": "I'll use a hash map, so it's O(n) time and O(n) space."},
    ],
    "tests": {"passed": 8, "total": 8, "firstFailure": None},
    "facts": {"durationSec": 1500.0, "firstCodeSec": 300.0, "longestSilenceSec": 140.0, "talkShare": 0.6,
              "questionsAsked": 1, "complexityStated": True, "ranCode": 2},
}


def area(name: str, score: Any = 3, reason: str = "Solid work.", quote: str | None = None) -> dict[str, Any]:
    return {"area": name, "score": score, "reason": reason, "quote": quote}


def reply(**overrides: Any) -> str:
    card: dict[str, Any] = {
        "areas": [area("problem_solving", 4, "Reached the hash map on their own.", "I'll use a hash map"),
                  area("coding", 3), area("communication", 3), area("verification", 3)],
        "overall": "hire",
        "nextTime": "Trace an example before you run it.",
    }
    card.update(overrides)
    return json.dumps(card)


def req(**overrides: Any) -> GradeRequest:
    return GradeRequest(**{**BODY, **overrides})


def by_area(card: Any) -> dict[str, Any]:
    return {a.area: a for a in card.areas}


# --- reference lookup ---

def test_reference_found_for_two_sum() -> None:
    ref = reference_solution(PROBLEMS, "two-sum")
    assert ref is not None and REFERENCE_LINE in ref


@pytest.mark.parametrize("slug", ["../etc/passwd", "two-sum/../x", "Two-Sum", "", "*", "two-sum\n"])
def test_reference_refuses_bad_slugs(slug: str) -> None:
    assert reference_solution(PROBLEMS, slug) is None


def test_reference_unknown_slug_is_none() -> None:
    assert reference_solution(PROBLEMS, "not-a-real-problem") is None


# --- prompt ---

def test_messages_hold_rubric_reference_facts_and_transcript() -> None:
    msgs = build_grade_messages(req(), "REFERENCE CODE HERE")
    assert [m["role"] for m in msgs] == ["system", "user"]
    system, user = msgs[0]["content"], msgs[1]["content"]
    assert "strict, fair interviewer" in system and RUBRIC in system
    assert "4 = reached an optimal approach on their own and explained the tradeoffs" in RUBRIC
    assert "leaning_hire" in RUBRIC
    assert "REFERENCE CODE HERE" in user and "not to be quoted" in user.lower()
    assert BODY["code"] in user
    assert "Tests passed: 8/8" in user
    assert "Longest silence: 140 s" in user
    assert "You: Can the array have negative numbers?" in user
    assert "Interviewer: Take it away." in user


def test_system_prompt_speaks_to_the_candidate() -> None:
    system = build_grade_messages(req(), "ref")[0]["content"]
    assert VOICE_RULE in system
    assert 'speaking directly to the candidate as "you"' in VOICE_RULE
    assert "never advice for the interviewer" in VOICE_RULE


def test_transcript_is_cut_to_last_30000_chars() -> None:
    lines = [{"at": float(i), "who": "you", "text": f"chunk{i:05d} " + "x" * 90} for i in range(600)]
    user = build_grade_messages(req(transcript=lines), "ref")[1]["content"]
    assert "chunk00599" in user and "chunk00000" not in user


# --- parse_scorecard ---

def test_valid_reply_round_trips() -> None:
    card = parse_scorecard(reply(), req())
    assert card is not None
    assert [a.area for a in card.areas] == ["problem_solving", "coding", "communication", "verification"]
    assert by_area(card)["problem_solving"].score == 4
    assert by_area(card)["problem_solving"].quote == "I'll use a hash map"
    assert card.overall == "hire" and card.nextTime == "Trace an example before you run it."


def test_text_around_json_is_ignored() -> None:
    card = parse_scorecard("Here is the scorecard:\n```json\n" + reply() + "\n```\nThanks!", req())
    assert card is not None and card.overall == "hire"


def test_not_json_is_none() -> None:
    assert parse_scorecard("I can't grade this.", req()) is None
    assert parse_scorecard("{not json}", req()) is None


def test_missing_area_is_none() -> None:
    assert parse_scorecard(reply(areas=[area("problem_solving"), area("coding"), area("communication")]), req()) is None


def test_duplicate_area_is_none() -> None:
    areas = [area("problem_solving"), area("coding"), area("coding"), area("verification")]
    assert parse_scorecard(reply(areas=areas), req()) is None


@pytest.mark.parametrize("score", [5, 0, "3", None, True])
def test_bad_score_is_none(score: Any) -> None:
    areas = [area("problem_solving", score), area("coding"), area("communication"), area("verification")]
    assert parse_scorecard(reply(areas=areas), req()) is None


def test_float_score_is_rounded() -> None:
    areas = [area("problem_solving", 3.0), area("coding", 2.6), area("communication"), area("verification")]
    card = parse_scorecard(reply(areas=areas), req())
    assert card is not None
    assert by_area(card)["problem_solving"].score == 3 and by_area(card)["coding"].score == 3


def test_bad_overall_is_none() -> None:
    assert parse_scorecard(reply(overall="strong_hire"), req()) is None


def test_made_up_quote_is_dropped_and_reason_kept() -> None:
    areas = [area("problem_solving", 3, "Good idea.", "I know the optimal trick already"),
             area("coding"), area("communication"), area("verification")]
    card = parse_scorecard(reply(areas=areas), req())
    assert card is not None
    assert by_area(card)["problem_solving"].quote is None
    assert by_area(card)["problem_solving"].reason == "Good idea."


def test_quote_matches_ignoring_case_and_punctuation() -> None:
    areas = [area("problem_solving", 3, "Good idea.", "i'll use a HASH map so it's o(n) time"),
             area("coding"), area("communication"), area("verification")]
    card = parse_scorecard(reply(areas=areas), req())
    assert card is not None
    assert by_area(card)["problem_solving"].quote == "i'll use a HASH map so it's o(n) time"


def test_quote_must_match_whole_words() -> None:
    # "use" only appears inside "because", so it isn't something the candidate said.
    said = req(transcript=[{"at": 1.0, "who": "you", "text": "I picked it because it's fast."}])
    areas = [area("problem_solving", 3, "Fine.", "use"), area("coding", 3, "Fine.", "because it's fast"),
             area("communication"), area("verification")]
    card = parse_scorecard(reply(areas=areas), said)
    assert card is not None
    assert by_area(card)["problem_solving"].quote is None
    assert by_area(card)["coding"].quote == "because it's fast"


def test_talk_share_is_described_as_time_spent_talking() -> None:
    user = build_grade_messages(req(), "ref")[1]["content"]
    assert "Time spent talking: 60% of the interview" in user
    assert "share of the talking" not in user


def test_silent_candidate_gets_communication_1() -> None:
    silent = req(transcript=[{"at": 5.0, "who": "interviewer", "text": "Take it away."}])
    areas = [area("problem_solving"), area("coding"), area("communication", 3, "Talked a lot.", "Take it away."),
             area("verification")]
    card = parse_scorecard(reply(areas=areas), silent)
    assert card is not None
    comm = by_area(card)["communication"]
    assert comm.score == 1 and comm.quote is None and comm.reason == SILENT_REASON


def test_failed_tests_cap_overall_at_leaning_hire() -> None:
    card = parse_scorecard(reply(overall="hire"), req(tests={"passed": 3, "total": 8, "firstFailure": "x"}))
    assert card is not None and card.overall == "leaning_hire"


def test_no_passing_tests_cap_overall_at_leaning_no() -> None:
    card = parse_scorecard(reply(overall="hire"), req(tests={"passed": 0, "total": 8, "firstFailure": "x"}))
    assert card is not None and card.overall == "leaning_no"


def test_cap_never_raises_overall() -> None:
    card = parse_scorecard(reply(overall="no_hire"), req(tests={"passed": 3, "total": 8, "firstFailure": "x"}))
    assert card is not None and card.overall == "no_hire"


def test_code_in_reason_and_next_time_is_replaced() -> None:
    areas = [area("problem_solving", 3, "They should write:\nfor i in range(n):\n    seen[x] = i"),
             area("coding"), area("communication"), area("verification")]
    card = parse_scorecard(reply(areas=areas, nextTime="return [seen[x], i]"), req())
    assert card is not None
    assert by_area(card)["problem_solving"].reason == CODE_REASON
    assert card.nextTime == CODE_NEXT_TIME


def test_long_text_is_cut_to_300() -> None:
    long = ("This is a sentence. " * 30).strip()
    areas = [area("problem_solving", 3, long), area("coding"), area("communication"), area("verification")]
    card = parse_scorecard(reply(areas=areas, nextTime=long), req())
    assert card is not None
    assert len(by_area(card)["problem_solving"].reason) <= 300 and len(card.nextTime) <= 300


# --- the route ---

class ScriptedProvider:
    """Gives one scripted reply per call, and remembers what it was sent."""

    def __init__(self, replies: list[str]) -> None:
        self.replies = replies
        self.seen: list[list[ChatMessage]] = []

    async def stream(self, messages: list[ChatMessage]) -> AsyncIterator[str]:
        self.seen.append(messages)
        yield self.replies[len(self.seen) - 1]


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
    app = create_app(Settings(db_path=tmp_path / "t.db", web_dist=tmp_path / "dist", problems_dir=PROBLEMS),
                     hint_provider=provider)
    with TestClient(app) as c:
        yield c


def post_grade(provider: object, tmp_path: Path, **overrides: Any) -> Any:
    for c in client_with(provider, tmp_path):
        return c.post("/api/interview/grade", json={**BODY, **overrides})


def test_unknown_problem_is_404(tmp_path: Path) -> None:
    provider = ScriptedProvider([reply()])
    r = post_grade(provider, tmp_path, slug="not-a-real-problem")
    assert r.status_code == 404 and r.json() == {"error": "unknown_problem"}
    assert provider.seen == []


def test_path_traversal_slug_is_404(tmp_path: Path) -> None:
    r = post_grade(ScriptedProvider([reply()]), tmp_path, slug="../etc/passwd")
    assert r.status_code == 404 and r.json() == {"error": "unknown_problem"}


def test_route_returns_scorecard_and_sends_reference(tmp_path: Path) -> None:
    provider = ScriptedProvider([reply()])
    r = post_grade(provider, tmp_path)
    assert r.status_code == 200
    assert r.json()["overall"] == "hire" and len(r.json()["areas"]) == 4
    assert REFERENCE_LINE in provider.seen[0][1]["content"]
    assert REFERENCE_LINE not in r.text


def test_route_never_returns_reference_even_if_model_quotes_it(tmp_path: Path) -> None:
    areas = [area("problem_solving", 3, "Fine.", REFERENCE_LINE), area("coding", 3, REFERENCE_LINE),
             area("communication"), area("verification")]
    r = post_grade(ScriptedProvider([reply(areas=areas, nextTime=REFERENCE_LINE)]), tmp_path)
    assert r.status_code == 200
    assert REFERENCE_LINE not in r.text


def test_route_retries_once_on_unreadable_reply(tmp_path: Path) -> None:
    provider = ScriptedProvider(["not json at all", reply()])
    r = post_grade(provider, tmp_path)
    assert r.status_code == 200 and r.json()["overall"] == "hire"
    assert len(provider.seen) == 2 and provider.seen[0] == provider.seen[1]


def test_two_unreadable_replies_are_502(tmp_path: Path) -> None:
    provider = ScriptedProvider(["nope", "still nope", reply()])
    r = post_grade(provider, tmp_path)
    assert r.status_code == 502 and r.json() == {"error": "grade_unreadable"}
    assert len(provider.seen) == 2


def test_unreachable_model_is_503(tmp_path: Path) -> None:
    r = post_grade(FailingProvider(), tmp_path)
    assert r.status_code == 503 and r.json() == {"error": "interview_model_unreachable"}


def test_problems_dir_setting_defaults_to_repo_problems() -> None:
    assert Settings().problems_dir == REPO_ROOT / "problems"


def test_slow_model_is_503(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(routes, "GRADE_DEADLINE", 0.05)
    r = post_grade(HangingProvider(), tmp_path)
    assert r.status_code == 503 and r.json() == {"error": "interview_model_unreachable"}


class SlowUnreadableProvider:
    """Takes a while to answer, and every answer is junk."""

    def __init__(self, delay: float) -> None:
        self.delay = delay
        self.calls = 0

    async def stream(self, messages: list[ChatMessage]) -> AsyncIterator[str]:
        self.calls += 1
        await asyncio.sleep(self.delay)
        yield "not json"


def test_grade_deadline_covers_both_attempts(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    # The first attempt uses most of the deadline, so the retry only gets what's left and runs out.
    monkeypatch.setattr(routes, "GRADE_DEADLINE", 0.3)
    provider = SlowUnreadableProvider(0.2)
    r = post_grade(provider, tmp_path)
    assert r.status_code == 503 and r.json() == {"error": "interview_model_unreachable"}
    assert provider.calls == 2


def test_grade_deadline_is_150_seconds_overall() -> None:
    # The browser waits 170 s (interviewClient.ts), so the server must give up first.
    assert routes.GRADE_DEADLINE == 150
    assert not hasattr(routes, "GRADE_TIMEOUT")


@pytest.mark.parametrize("text", ["", "- just\n- a list\n", "slug: x\n", "solution: ''\n", "solution: 42\n",
                                  "solution: [unclosed\n"])
def test_reference_is_none_for_broken_yaml(tmp_path: Path, text: str) -> None:
    (tmp_path / "unit").mkdir()
    (tmp_path / "unit" / "broken.yaml").write_text(text)
    assert reference_solution(tmp_path, "broken") is None


@pytest.mark.parametrize("share", [-0.1, 1.5])
def test_talk_share_out_of_range_is_422(tmp_path: Path, share: float) -> None:
    provider = ScriptedProvider([reply()])
    r = post_grade(provider, tmp_path, facts={**BODY["facts"], "talkShare": share})
    assert r.status_code == 422 and provider.seen == []
