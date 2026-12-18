"""Grading a finished mock interview: the model fills in a rubric scorecard.

The model sees the transcript, the final code, the test results, a few measured facts and
the problem's reference solution (so it can judge correctness and complexity). Its reply is
checked hard before the app sees it: wrong shapes are rejected, invented quotes are dropped,
the overall is capped by the tests, and anything that reads like code is replaced. The
reference solution never leaves the server.
"""
import json
import re
import string
from pathlib import Path
from typing import Any, Literal, cast, get_args

import yaml
from pydantic import BaseModel, Field

from leetlocal_server.hints.provider import ChatMessage
from leetlocal_server.hints.run_note import _shorten, looks_like_code  # pyright: ignore[reportPrivateUsage]
from leetlocal_server.interview.turn import Line

CODE_CAP = 8000
TRANSCRIPT_CAP = 30_000

AreaName = Literal["problem_solving", "coding", "communication", "verification"]
Overall = Literal["no_hire", "leaning_no", "leaning_hire", "hire"]
AREAS: tuple[str, ...] = get_args(AreaName)
# Worst to best, so a cap can be applied by comparing positions.
OVERALLS: tuple[str, ...] = get_args(Overall)

SILENT_REASON = "You didn't say anything during the interview."
CODE_REASON = "(Reason removed because it contained code.)"
CODE_NEXT_TIME = "Talk through your approach before you code it."

# Problem slugs are lowercase words joined by hyphens. Anything else could reach outside problems/.
_SLUG = re.compile(r"[a-z0-9-]+")

RUBRIC = """\
Problem solving:
  1 = no workable approach;
  2 = brute force only, or an approach with a major flaw;
  3 = a good approach, with some prompting or a few missteps;
  4 = reached an optimal approach on their own and explained the tradeoffs.
Coding:
  1 = little or non-working code;
  2 = code with several bugs or hard to follow;
  3 = working code with minor issues;
  4 = clean, correct, idiomatic Python.
Communication:
  1 = mostly silent or unclear;
  2 = explained only some of their thinking;
  3 = talked through most decisions;
  4 = clear throughout, asked good clarifying questions, easy to follow.
Verification:
  1 = never checked their work;
  2 = some checking, or missed obvious cases;
  3 = traced an example or named edge cases;
  4 = tested methodically, found and fixed their own bugs, stated complexity correctly.
Overall: no_hire, leaning_no, leaning_hire or hire."""

# The scorecard is read by the candidate, so it talks to them rather than about them.
VOICE_RULE = (
    'Write every reason and nextTime speaking directly to the candidate as "you" '
    '(for example "You explained the tradeoffs clearly."), never as "the candidate". '
    'nextTime is one piece of advice for the candidate to try in their next interview '
    '(for example "Next time, state the complexity before coding."), never advice for the interviewer.'
)

GRADER_RULES = (
    "You are a strict, fair interviewer writing up a coding interview. "
    "Score only from the transcript, the final code, the test results and the measured facts. "
    "A reference solution is provided so you can judge correctness and complexity. "
    "Never quote it, describe it line by line, or include any code. "
    "Each area needs a one-sentence reason and a short quote (under 20 words), copied exactly from what "
    "the candidate said (lines marked You). Use null if they said nothing relevant. "
    f"{VOICE_RULE}\n\n"
    f"Rubric:\n{RUBRIC}\n\n"
    'Reply with only JSON in the form {"areas":[{"area":"problem_solving","score":3,"reason":"…","quote":"…"}, '
    '… all four …],"overall":"leaning_hire","nextTime":"one sentence"}.'
)


class Facts(BaseModel):
    durationSec: float
    firstCodeSec: float | None
    longestSilenceSec: float
    talkShare: float = Field(ge=0, le=1)  # share of the live interview time the candidate spent speaking
    questionsAsked: int
    complexityStated: bool
    ranCode: int = 0


class Tests(BaseModel):
    passed: int
    total: int
    firstFailure: str | None


class GradeRequest(BaseModel):
    slug: str
    title: str
    statement: str
    code: str
    transcript: list[Line]
    tests: Tests
    facts: Facts


class AreaScore(BaseModel):
    area: AreaName
    score: Literal[1, 2, 3, 4]
    reason: str
    quote: str | None


class Scorecard(BaseModel):
    areas: list[AreaScore]
    overall: Overall
    nextTime: str


def reference_solution(problems_dir: Path, slug: str) -> str | None:
    """The problem's reference solution, or None for a bad or unknown slug."""
    # fullmatch, because a plain match with "$" would let a trailing newline through.
    if not _SLUG.fullmatch(slug):
        return None
    path = next(problems_dir.glob(f"*/{slug}.yaml"), None)
    if path is None:
        return None
    # A broken or half-written problem file means "no reference", not a server crash.
    try:
        data: Any = yaml.safe_load(path.read_text())
    except yaml.YAMLError:
        return None
    if not isinstance(data, dict):
        return None
    solution: Any = cast(dict[str, Any], data).get("solution")
    return solution if isinstance(solution, str) and solution.strip() else None


def _speaker(who: str) -> str:
    return "You" if who == "you" else "Interviewer"


def _facts_in_words(facts: Facts) -> str:
    first_code = "never" if facts.firstCodeSec is None else f"{facts.firstCodeSec:.0f} s in"
    return "\n".join([
        f"Length: {facts.durationSec / 60:.0f} min",
        f"First code typed: {first_code}",
        f"Longest silence: {facts.longestSilenceSec:.0f} s",
        f"Time spent talking: {facts.talkShare * 100:.0f}% of the interview",
        f"Clarifying questions asked: {facts.questionsAsked}",
        f"Stated time/space complexity: {'yes' if facts.complexityStated else 'no'}",
        f"Times they ran the code: {facts.ranCode}",
    ])


def build_grade_messages(req: GradeRequest, reference: str) -> list[ChatMessage]:
    tests = f"Tests passed: {req.tests.passed}/{req.tests.total}"
    if req.tests.firstFailure:
        tests += f"\nFirst failing test:\n{req.tests.firstFailure}"
    transcript = "\n".join(f"{_speaker(ln.who)}: {ln.text}" for ln in req.transcript)[-TRANSCRIPT_CAP:]
    parts = [
        f"Problem: {req.title}\n\n{req.statement}",
        f"Reference solution (for your judgement only, not to be quoted):\n{reference.strip()}",
        f"The candidate's final code:\n{req.code[:CODE_CAP].strip() or '(nothing written)'}",
        tests,
        f"Measured facts:\n{_facts_in_words(req.facts)}",
        f"The whole transcript:\n{transcript or '(no one said anything)'}",
    ]
    return [{"role": "system", "content": GRADER_RULES},
            {"role": "user", "content": "\n\n".join(parts)}]


def _normalise(text: str) -> str:
    """Lowercase, drop punctuation and squash spaces, so a quote can be matched loosely."""
    no_punct = text.lower().translate(str.maketrans("", "", string.punctuation))
    return " ".join(no_punct.split())


def _score(value: object) -> int | None:
    # bool is a kind of int in Python, but true/false is not a score.
    if isinstance(value, bool):
        return None
    if isinstance(value, float):
        value = round(value)
    if isinstance(value, int) and 1 <= value <= 4:
        return value
    return None


def _clean_text(text: str, replacement: str) -> str:
    return replacement if looks_like_code(text) else _shorten(" ".join(text.split()))


def parse_scorecard(reply: str, req: GradeRequest) -> Scorecard | None:
    """Check and tidy the model's scorecard. None means the reply can't be used at all."""
    start, end = reply.find("{"), reply.rfind("}")
    if start < 0 or end < start:
        return None
    try:
        data: Any = json.loads(reply[start:end + 1])
    except json.JSONDecodeError:
        return None
    if not isinstance(data, dict):
        return None
    card = cast(dict[str, Any], data)

    raw_areas: Any = card.get("areas")
    if not isinstance(raw_areas, list):
        return None
    found: dict[str, dict[str, Any]] = {}
    for item in cast(list[Any], raw_areas):
        if not isinstance(item, dict):
            return None
        entry = cast(dict[str, Any], item)
        name = entry.get("area")
        # Every area exactly once: an unknown or repeated one makes the whole card unusable.
        if name not in AREAS or name in found:
            return None
        found[name] = entry
    if len(found) != len(AREAS):
        return None

    overall = card.get("overall")
    next_time = card.get("nextTime")
    if overall not in OVERALLS or not isinstance(next_time, str):
        return None

    candidate_lines = [ln.text for ln in req.transcript if ln.who == "you" and ln.text.strip()]
    said = _normalise(" ".join(candidate_lines))

    areas: list[AreaScore] = []
    for name in AREAS:
        entry = found[name]
        score = _score(entry.get("score"))
        reason = entry.get("reason")
        if score is None or not isinstance(reason, str):
            return None
        quote = entry.get("quote")
        # Keep a quote only if the candidate really said it, as whole words: padding both sides
        # with spaces stops "use" matching inside "because".
        if not isinstance(quote, str) or not _normalise(quote) or f" {_normalise(quote)} " not in f" {said} ":
            quote = None
        if name == "communication" and not candidate_lines:
            score, quote, reason = 1, None, SILENT_REASON
        areas.append(AreaScore.model_validate(
            {"area": name, "score": score, "reason": _clean_text(reason, CODE_REASON), "quote": quote}))

    # Failing tests limit how good the overall can be.
    best = len(OVERALLS) - 1
    if req.tests.total > 0 and req.tests.passed < req.tests.total:
        best = OVERALLS.index("leaning_hire")
    if req.tests.passed == 0:
        best = OVERALLS.index("leaning_no")
    capped = OVERALLS[min(OVERALLS.index(cast(str, overall)), best)]

    return Scorecard.model_validate(
        {"areas": areas, "overall": capped, "nextTime": _clean_text(next_time, CODE_NEXT_TIME)})
