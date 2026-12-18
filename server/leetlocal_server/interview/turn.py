"""The interviewer's spoken replies: answering a clarifying question, or asking about an edge case.

The model plays an interviewer who mostly listens. It sees the problem, the candidate's
code so far and the recent conversation, never a reference solution. Whatever it says is
cleaned before the app speaks it, so code never gets read out.
"""
import re
from typing import Literal

from pydantic import BaseModel, model_validator

from leetlocal_server.hints.provider import ChatMessage
from leetlocal_server.hints.run_note import _shorten, looks_like_code  # pyright: ignore[reportPrivateUsage]

CODE_CAP = 8000
# How many of the most recent transcript lines the model gets to see.
TRANSCRIPT_LINES = 12

INTERVIEWER_RULES = (
    "You are a software engineering interviewer at a large tech company running a 45-minute coding interview "
    "in Python. You mostly listen. You never give the approach, name the algorithm or data structure to use, "
    "or write code. Answer clarifying questions about the problem (inputs, outputs, constraints, edge cases) "
    "briefly and factually, from the statement and constraints. If the statement doesn't say, pick a sensible "
    "answer and state it. If asked how to solve it or whether an idea is right, say it's their call and ask "
    "them to talk you through their thinking. Reply in one or two short spoken sentences, with no lists, "
    "no markdown and no code."
)

ANSWER_INSTRUCTION = (
    "If this is a question to you, answer it. "
    "If they are just thinking aloud and not asking you anything, reply with exactly PASS."
)

EDGE_CASE_INSTRUCTION = (
    "They say they're done. Ask one short question about a specific edge case their code may not handle "
    "(for example an empty input, a single element, duplicates or negative numbers), chosen by reading "
    "their code. Don't say whether the code handles it."
)

# Said instead of anything the model writes that reads like code.
DECLINE_LINE = "I'd rather hear how you'd approach it. Talk me through your thinking."
EDGE_CASE_FALLBACK = "What happens with an empty input?"

# "PASS", in any case, with an optional full stop.
_PASS = re.compile(r"^pass\.?$", re.IGNORECASE)


class Line(BaseModel):
    at: float  # seconds since the interview started
    who: Literal["you", "interviewer"]
    text: str
    typed: bool = False


class TurnRequest(BaseModel):
    mode: Literal["answer", "edge_case"]
    title: str
    statement: str
    constraints: list[str] = []
    code: str
    transcript: list[Line] = []
    question: str | None = None

    # Answering needs something to answer.
    @model_validator(mode="after")
    def _answer_needs_question(self) -> "TurnRequest":
        if self.mode == "answer" and not (self.question or "").strip():
            raise ValueError("answer mode needs a non-blank question")
        return self


def _speaker(who: str) -> str:
    return "You" if who == "you" else "Interviewer"


def build_turn_messages(req: TurnRequest) -> list[ChatMessage]:
    parts = [f"Problem: {req.title}\n\n{req.statement}"]
    if req.constraints:
        parts.append("Constraints:\n" + "\n".join(f"- {c}" for c in req.constraints))
    code = req.code[:CODE_CAP].strip()
    parts.append(f"Their code so far:\n{code or '(nothing written yet)'}")
    recent = req.transcript[-TRANSCRIPT_LINES:]
    if recent:
        parts.append("The conversation so far:\n" + "\n".join(f"{_speaker(ln.who)}: {ln.text}" for ln in recent))
    if req.mode == "answer":
        parts.append(f'The candidate just said: "{(req.question or "").strip()}"')
        parts.append(ANSWER_INSTRUCTION)
    else:
        parts.append(EDGE_CASE_INSTRUCTION)
    return [{"role": "system", "content": INTERVIEWER_RULES},
            {"role": "user", "content": "\n\n".join(parts)}]


def clean_turn_reply(reply: str, mode: str) -> str:
    """Turn the model's reply into one short spoken line, or "" when the interviewer stays quiet."""
    text = reply.strip().replace("`", "")
    if _PASS.match(text.strip()):
        return ""
    if looks_like_code(text):
        return DECLINE_LINE if mode == "answer" else EDGE_CASE_FALLBACK
    return _shorten(" ".join(text.split()))
