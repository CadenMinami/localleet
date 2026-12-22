"""The daily streak, worked out on the Mac so the phone reminder can mention it.

The app works the streak out for itself in web/src/domain/streak.ts. This is a second
copy of the same rules, and tests/fixtures/streak_cases.json holds examples that both
copies are tested against. Change one and the other's tests should fail.

The rules: a day counts when at least `daily_goal` problems were passed on it. Every
7 days in a row earns a streak freeze (2 at most), and a freeze is spent on a missed
day so one bad day doesn't end the streak.
"""
from collections import Counter
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

DAYS_PER_FREEZE = 7
MAX_FREEZES = 2


@dataclass(frozen=True)
class Streak:
    current: int
    freezes: int
    met_today: bool


def solves_per_day(attempts: list[dict[str, Any]]) -> Counter[str]:
    """How many problems were passed on each calendar day. Imports don't count."""
    return Counter(a["localDay"] for a in attempts if a["kind"] == "solve" and a["passed"])


def streak_state(attempts: list[dict[str, Any]], daily_goal: int, today: date) -> Streak:
    counts = solves_per_day(attempts)
    met = {date.fromisoformat(day) for day, n in counts.items() if n >= daily_goal}
    if not met:
        return Streak(current=0, freezes=0, met_today=False)

    current = 0
    freezes = 0
    day = min(met)
    while day <= today:
        if day in met:
            current += 1
            if current % DAYS_PER_FREEZE == 0:
                freezes = min(MAX_FREEZES, freezes + 1)
        elif day == today:
            pass  # Today isn't over yet, so it can't be a missed day.
        elif current > 0 and freezes > 0:
            freezes -= 1
        else:
            current = 0
        day += timedelta(days=1)
    return Streak(current=current, freezes=freezes, met_today=today in met)
