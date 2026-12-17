"""Run notes: after a failed run, the model names the thinking mistake and tags it.

Uses the same model and the same tutoring rules as hints. The model sees only the
problem, the user's own code (now and from their last failed run), and the failure,
never a reference solution.
"""
import re
from typing import Literal, get_args

from pydantic import BaseModel, Field, field_validator

from leetlocal_server.hints.prompt import SYSTEM_RULES
from leetlocal_server.hints.provider import ChatMessage

CODE_CAP = 8000
FAILURE_CAP = 1000
NOTE_CAP = 300

Tag = Literal["pattern", "edge-case", "off-by-one", "too-slow", "syntax", "other"]
TAGS: tuple[str, ...] = get_args(Tag)

NOTE_INSTRUCTION = (
    "Name the one main mistake in their thinking that made this run fail (not just the symptom), "
    "in at most two short sentences, under 35 words in total. Use plain words: no code formatting and no backticks. "
    "If previous code is given and the same mistake repeats, say so. "
    "Then on its own last line write TAG: and one of: pattern, edge-case, off-by-one, too-slow, syntax, other."
)

# A line like "TAG: pattern", allowing any case, spaces, and wrapping backticks or bold stars.
_TAG_LINE = re.compile(r"^[\s`*_]*tag\s*:\s*(?P<value>.*?)[\s`*_.]*$", re.IGNORECASE)

# Signs the model wrote code instead of a note: a fenced block (a line starting with ```),
# a Python definition, or a line shaped like a Python statement ("for i in ...:", "return x").
# Prose such as "a for loop that stops early" doesn't match, because these must start the line
# and the block statements must end with a colon.
_CODE_LINE = re.compile(
    r"^\s*(```"
    r"|def \w+\s*\(|class \w+\b.*:\s*$"
    r"|(for|while|if|elif|else|with|try|except)\b.*:\s*$"
    r"|return\b|\w+(\[.*\])?\s*[-+*/]?=[^=])",
    re.MULTILINE,
)


def looks_like_code(text: str) -> bool:
    """True when the text contains a code block or a line that reads like Python."""
    return bool(_CODE_LINE.search(text))


class RunNoteRequest(BaseModel):
    title: str
    statement: str
    code: str
    previousCode: str | None = None
    failingTest: str | None = None
    error: str | None = None
    failedCount: int = Field(default=1, ge=1)

    # Long input is cut rather than rejected, so a huge traceback still gets a note.
    @field_validator("code", "previousCode")
    @classmethod
    def _cap_code(cls, value: str | None) -> str | None:
        return value[:CODE_CAP] if value is not None else None

    @field_validator("failingTest", "error")
    @classmethod
    def _cap_failure(cls, value: str | None) -> str | None:
        return value[:FAILURE_CAP] if value is not None else None


def build_run_note_messages(req: RunNoteRequest) -> list[ChatMessage]:
    parts = [f"Problem: {req.title}\n\n{req.statement}",
             f"Their code for this run:\n{req.code.strip() or '(nothing written yet)'}"]
    if req.previousCode:
        parts.append(f"Their code from the previous failed run:\n{req.previousCode.strip()}")
    if req.failingTest:
        parts.append(f"First failing test:\n{req.failingTest}")
    if req.error:
        parts.append(f"What went wrong:\n{req.error}")
    if req.failedCount > 1:
        parts.append(f"{req.failedCount} tests failed in this run.")
    parts.append(NOTE_INSTRUCTION)
    return [{"role": "system", "content": SYSTEM_RULES},
            {"role": "user", "content": "\n\n".join(parts)}]


def _as_tag(value: str) -> Tag:
    cleaned = re.sub(r"[\s_]+", "-", value.strip("`*_. ").lower())
    return cleaned if cleaned in TAGS else "other"  # type: ignore[return-value]


def parse_reply(reply: str) -> tuple[str, Tag]:
    """Split the model's reply into the note and its tag. A missing or unknown tag becomes "other".

    If the reply contains code, the note comes back empty so the app keeps its own note:
    run notes must never hand over code that solves the problem.
    """
    tag: Tag = "other"
    kept: list[str] = []
    for line in reply.splitlines():
        match = _TAG_LINE.match(line)
        if match:
            tag = _as_tag(match.group("value"))
        else:
            kept.append(line)
    if looks_like_code("\n".join(kept)):
        return "", tag
    # Notes show as plain text, so drop backticks (keeping the words inside) and extra spaces.
    note = " ".join(" ".join(kept).replace("`", "").split())
    return _shorten(note), tag


def _shorten(note: str) -> str:
    """Keep the note within NOTE_CAP, ending at a whole sentence when possible and never mid-word."""
    if len(note) <= NOTE_CAP:
        return note
    # Prefer the last full sentence that fits.
    window = note[:NOTE_CAP + 1]
    sentence_end = max(window.rfind(mark) for mark in (". ", "! ", "? "))
    if sentence_end >= 0:
        return note[:sentence_end + 1]
    # Otherwise stop at the last whole word and mark the cut, leaving room for the "…".
    space = note[:NOTE_CAP].rfind(" ")
    body = note[:space] if space > 0 else note[:NOTE_CAP - 1]
    return body.rstrip() + "…"
