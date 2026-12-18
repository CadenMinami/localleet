"""Checks the interview grader can tell a strong, a weak and a silent interview apart.

Three Two Sum mock interviews (in tools/interview_fixtures) are sent to the real
/api/interview/grade route, which uses the local Ollama model. Each scorecard is printed.
It exits 1 unless the score totals rank strong > weak > silent and the strong
interview's overall is leaning_hire or hire.

Run (Ollama must be running):
    .venv/bin/python -m tools.eval_interview
    .venv/bin/python -m tools.eval_interview --model gemma4:26b
"""
import argparse
import json
import os
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))

from fastapi.testclient import TestClient
from leetlocal_server.app import create_app
from leetlocal_server.config import Settings

FIXTURES = Path(__file__).resolve().parent / "interview_fixtures"
ORDER = ["strong", "weak", "silent"]


def grade(client: TestClient, name: str) -> tuple[dict[str, Any] | None, float]:
    body = json.loads((FIXTURES / f"{name}.json").read_text())
    start = time.monotonic()
    response = client.post("/api/interview/grade", json=body)
    seconds = time.monotonic() - start
    print(f"\n--- {name} ({seconds:.1f}s, HTTP {response.status_code})")
    if response.status_code != 200:
        print(response.text)
        return None, seconds
    card: dict[str, Any] = response.json()
    for area in card["areas"]:
        quote = f'  "{area["quote"]}"' if area["quote"] else ""
        print(f"  {area['area']:<16} {area['score']}  {area['reason']}{quote}")
    print(f"  overall: {card['overall']}\n  next time: {card['nextTime']}")
    return card, seconds


def total(card: dict[str, Any]) -> int:
    return sum(int(area["score"]) for area in card["areas"])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default=None, help="Ollama model name (default: the server's hint model)")
    parser.add_argument("--ollama", default=None, help="Ollama URL (default: the server's setting)")
    args = parser.parse_args()
    if args.model:
        os.environ["LEETLOCAL_HINT_MODEL"] = args.model
    if args.ollama:
        os.environ["LEETLOCAL_OLLAMA_URL"] = args.ollama

    # A throwaway database, so the eval never touches ~/.leetlocal.
    with tempfile.TemporaryDirectory() as scratch:
        settings = Settings(db_path=Path(scratch) / "eval.db", web_dist=Path(scratch) / "dist")
        print(f"Grading with {settings.hint_model} at {settings.ollama_url}")
        with TestClient(create_app(settings)) as client:
            cards = {name: grade(client, name)[0] for name in ORDER}

    if any(card is None for card in cards.values()):
        print("\nFAIL: at least one interview could not be graded")
        sys.exit(1)
    sums = {name: total(card) for name, card in cards.items() if card is not None}
    strong_overall = cards["strong"]["overall"] if cards["strong"] else None
    print("\nScore totals: " + ", ".join(f"{name} {sums[name]}" for name in ORDER))
    ordered = sums["strong"] > sums["weak"] > sums["silent"]
    strong_ok = strong_overall in ("leaning_hire", "hire")
    if ordered and strong_ok:
        print("PASS: strong > weak > silent, and strong is " + str(strong_overall))
        return
    if not ordered:
        print("FAIL: totals are not ordered strong > weak > silent")
    if not strong_ok:
        print(f"FAIL: strong overall is {strong_overall}, expected leaning_hire or hire")
    sys.exit(1)


if __name__ == "__main__":
    main()
