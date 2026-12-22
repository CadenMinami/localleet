"""The server's streak rules, checked against the examples shared with the web app."""
import json
from datetime import date
from pathlib import Path
from typing import Any

import pytest
from leetlocal_server.streak import streak_state

from tests.conftest import attempt

CASES: list[dict[str, Any]] = json.loads((Path(__file__).parent / "fixtures" / "streak_cases.json").read_text())


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_matches_the_shared_examples(case: dict[str, Any]) -> None:
    attempts = [attempt("two-sum", localDay=day) for day in case["solvedDays"]]
    streak = streak_state(attempts, case["dailyGoal"], date.fromisoformat(case["today"]))
    assert {"current": streak.current, "freezes": streak.freezes, "metToday": streak.met_today} == case["expect"]


def test_failed_and_imported_attempts_do_not_count() -> None:
    attempts = [attempt("two-sum", localDay="2026-12-01", passed=False, rating="failed"),
                attempt("3sum", localDay="2026-12-01", kind="import", rating=None)]
    assert streak_state(attempts, 1, date(2026, 12, 1)).current == 0
