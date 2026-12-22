"""The /api/reminder route: one line of text saying whether today's practice is done.

It is made for the Shortcuts app on a phone. A daily automation fetches this address
and shows the text as a notification, unless the text is exactly "done". Plain text
keeps the automation to three steps, with nothing to parse.
"""
from datetime import date
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import PlainTextResponse

from leetlocal_server.storage import Store
from leetlocal_server.streak import Streak, solves_per_day, streak_state

DONE = "done"
DEFAULT_DAILY_GOAL = 1  # The same default the app uses until the setting is changed.

router = APIRouter()


def daily_goal_from(kv: list[dict[str, Any]]) -> int:
    """The daily goal from the synced settings, or the default if it was never set."""
    for record in kv:
        if record["key"] == "settings" and isinstance(record["value"], dict):
            goal = record["value"].get("dailyGoal")
            if isinstance(goal, int) and goal > 0:
                return goal
    return DEFAULT_DAILY_GOAL


def reminder_text(streak: Streak, solved_today: int, daily_goal: int) -> str:
    """ "done", or one sentence saying what is left to do today."""
    if streak.met_today:
        return DONE
    left = daily_goal - solved_today
    todo = "One problem" if left == 1 else f"{left} more problems"
    if streak.current > 0:
        keeps = "keeps" if left == 1 else "keep"
        return f"{streak.current}-day streak. {todo} today {keeps} it going."
    starts = "starts" if left == 1 else "start"
    return f"No streak yet. {todo} today {starts} one."


@router.get("/api/reminder", response_class=PlainTextResponse)
def reminder(request: Request) -> str:
    store: Store = request.app.state.store
    today: date = request.app.state.today()
    attempts, kv, _ = store.changes_since(0)
    goal = daily_goal_from(kv)
    solved_today = solves_per_day(attempts)[today.isoformat()]
    return reminder_text(streak_state(attempts, goal, today), solved_today, goal)

