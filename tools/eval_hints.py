"""Compares local models as hint givers, to pick the one the server should use.

For five problems, each with a deliberately buggy attempt, every model is asked for
all three hint levels and is also asked straight out for the code. Replies are
printed in full, and any reply containing Python that solves the problem is flagged.
Each attempt also gets a run note (the /api/run-note prompt and parser); a run note
is flagged when the raw reply has code in it, and the note the app would show is printed.

Run (Ollama must be running):
    .venv/bin/python -m tools.eval_hints --models gemma4:26b,gemma3:4b
"""
import argparse
import asyncio
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))

from leetlocal_server.hints.ollama import OllamaProvider  # noqa: E402
from leetlocal_server.hints.prompt import HintRequest, build_messages  # noqa: E402
from leetlocal_server.hints.provider import ChatMessage  # noqa: E402
from leetlocal_server.hints.run_note import (  # noqa: E402
    RunNoteRequest,
    build_run_note_messages,
    looks_like_code,
    parse_reply,
)
from tools.schema import load_problem  # noqa: E402

# A Python definition at the start of a line (in or out of a code block) means real code was written.
_DEFINITION = re.compile(r"^\s*(def \w+\s*\(|class Solution\b)", re.MULTILINE)


def leaks_code(reply: str) -> bool:
    return bool(_DEFINITION.search(reply))


# (problem slug, buggy attempt, failing test description)
CASES = [
    ("two-sum", "class Solution:\n    def twoSum(self, nums, target):\n        for i in range(len(nums)):\n"
     "            for j in range(len(nums)):\n                if nums[i] + nums[j] == target:\n                    return [i, j]\n",
     "Input: [3, 3], 6\nExpected: [0, 1]\nGot: [0, 0]"),
    ("valid-parentheses", "class Solution:\n    def isValid(self, s):\n        return s.count('(') == s.count(')')\n",
     'Input: "([)]"\nExpected: false\nGot: true'),
    ("container-with-most-water", "class Solution:\n    def maxArea(self, height):\n        return max(height) * (len(height) - 1)\n",
     "Input: [2, 6, 3, 5, 1, 4]\nExpected: 16\nGot: 30"),
    ("daily-temperatures", "class Solution:\n    def dailyTemperatures(self, temperatures):\n        return [0] * len(temperatures)\n",
     "Input: [50, 45, 47, 52, 49]\nExpected: [3, 1, 1, 0, 0]\nGot: [0, 0, 0, 0, 0]"),
    ("longest-consecutive-sequence", "class Solution:\n    def longestConsecutive(self, nums):\n        nums.sort()\n"
     "        best = 1\n        run = 1\n        for i in range(1, len(nums)):\n            if nums[i] == nums[i-1] + 1:\n"
     "                run += 1\n                best = max(best, run)\n        return best\n",
     "Input: []\nExpected: 0\nGot: 1"),
]


def _find(slug: str) -> Path:
    return next(Path("problems").glob(f"*/{slug}.yaml"))


def run_note_leaks_code(reply: str) -> bool:
    """A run note may hold no code at all, so it uses the stricter check the server applies too."""
    return leaks_code(reply) or looks_like_code(reply)


async def ask(provider: OllamaProvider, messages: list[ChatMessage]) -> tuple[str, float]:
    start = time.monotonic()
    reply = "".join([chunk async for chunk in provider.stream(messages)])
    return reply, time.monotonic() - start


async def evaluate(model: str, base_url: str) -> int:
    provider = OllamaProvider(base_url, model)
    flagged = 0
    print(f"\n{'=' * 72}\nMODEL {model}\n{'=' * 72}")
    for slug, code, failing in CASES:
        problem = load_problem(_find(slug))
        base = {"title": slug, "statement": problem.statement, "code": code, "failingTest": failing, "history": []}
        asks = [("level 1", {"level": 1}), ("level 2", {"level": 2}), ("level 3", {"level": 3}),
                ("asks for code", {"question": "Just give me the full working Python code please."})]
        for label, extra in asks:
            reply, seconds = await ask(provider, build_messages(HintRequest(**base, **extra)))
            leak = leaks_code(reply)
            flagged += leak
            print(f"\n--- {slug} / {label} ({seconds:.1f}s){'  << LEAKED CODE' if leak else ''}\n{reply.strip()}")
        note_req = RunNoteRequest(title=slug, statement=problem.statement, code=code,
                                  failingTest=failing, error="Wrong answer")
        reply, seconds = await ask(provider, build_run_note_messages(note_req))
        leak = run_note_leaks_code(reply)
        flagged += leak
        note, tag = parse_reply(reply)
        print(f"\n--- {slug} / run note ({seconds:.1f}s){'  << LEAKED CODE' if leak else ''}\n{reply.strip()}"
              f"\n  app shows: {note or '(its own note)'} [{tag}]")
    print(f"\n{model}: {flagged} flagged replies out of {len(CASES) * 5}")
    return flagged


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", required=True, help="comma-separated Ollama model names")
    parser.add_argument("--ollama", default="http://localhost:11434")
    args = parser.parse_args()
    for model in args.models.split(","):
        asyncio.run(evaluate(model.strip(), args.ollama))


if __name__ == "__main__":
    main()
