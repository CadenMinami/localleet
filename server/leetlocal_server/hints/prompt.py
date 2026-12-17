"""Builds what the model is told for each hint request.

The model only ever sees the problem, the user's own code, and the failing test,
never a reference solution, and is told not to write one.
"""
from typing import Literal

from pydantic import BaseModel, model_validator

from leetlocal_server.hints.provider import ChatMessage

SYSTEM_RULES = """You are a patient coding tutor helping someone practise an interview-style problem in Python.
Your job is to get them unstuck, not to solve it for them.

Rules:
- You never write Python that solves the problem, in whole or in part.
- Do not use code blocks, except for pseudocode when you are asked for an outline.
- Talk about their code specifically: what it does, where it goes wrong, and why.
  You may point at an exact line or bug in their code.
- If they ask for the answer or the code, kindly decline and offer the next hint level instead.
- Keep it short and plain. No headings."""

LEVEL_INSTRUCTIONS = {
    1: "Give a nudge: one or two sentences pointing toward the key idea. Don't name the full approach.",
    2: ("Explain the approach in words that solves this problem within its constraints (not just what their code "
        "does now), step by step, plus its time and space complexity. Say briefly how it differs from their attempt. No code."),
    3: ("Give a numbered pseudocode outline of an approach that solves this problem within its constraints. "
        "Put the outline in one fenced code block, written as plain-words pseudocode with indentation for loops "
        "and branches, not Python. Keep it to the steps; leave the coding to them."),
}


class HintRequest(BaseModel):
    title: str
    statement: str
    code: str
    failingTest: str | None = None
    level: Literal[1, 2, 3] | None = None
    question: str | None = None
    history: list[ChatMessage] = []

    @model_validator(mode="after")
    def _needs_something_to_answer(self) -> "HintRequest":
        if self.level is None and not (self.question or "").strip():
            raise ValueError("send a hint level or a question")
        return self


def _context(req: HintRequest) -> str:
    parts = [f"Problem: {req.title}\n\n{req.statement}",
             f"Their current code:\n{req.code.strip() or '(nothing written yet)'}"]
    if req.failingTest:
        parts.append(f"Latest failing test:\n{req.failingTest}")
    return "\n\n".join(parts)


def build_messages(req: HintRequest) -> list[ChatMessage]:
    ask = LEVEL_INSTRUCTIONS[req.level] if req.level else f"Their question: {req.question}"
    final: ChatMessage = {"role": "user", "content": f"{_context(req)}\n\n{ask}"}
    return [{"role": "system", "content": SYSTEM_RULES}, *req.history, final]
