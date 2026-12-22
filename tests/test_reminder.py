"""The /api/reminder route that the phone's daily automation asks."""
from datetime import date

from fastapi.testclient import TestClient

from tests.conftest import attempt, body, kv

TODAY = date(2026, 12, 14)


def ask(client: TestClient) -> str:
    client.app.state.today = lambda: TODAY  # type: ignore[attr-defined]
    response = client.get("/api/reminder")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/plain")
    return response.text


def test_no_practice_ever(client: TestClient) -> None:
    assert ask(client) == "No streak yet. One problem today starts one."


def test_done_once_todays_goal_is_met(client: TestClient) -> None:
    client.post("/api/sync", json=body("phone", 0, [attempt("two-sum", localDay="2026-12-14")]))
    assert ask(client) == "done"


def test_names_the_streak_that_is_at_stake(client: TestClient) -> None:
    solved = [attempt("two-sum", localDay="2026-12-12"), attempt("3sum", localDay="2026-12-13")]
    client.post("/api/sync", json=body("phone", 0, solved))
    assert ask(client) == "2-day streak. One problem today keeps it going."


def test_imported_and_failed_attempts_are_not_practice(client: TestClient) -> None:
    tried = [attempt("two-sum", localDay="2026-12-14", kind="import", rating=None),
             attempt("3sum", localDay="2026-12-14", passed=False, rating="failed")]
    client.post("/api/sync", json=body("phone", 0, tried))
    assert ask(client) == "No streak yet. One problem today starts one."


def test_a_higher_daily_goal_counts_what_is_left(client: TestClient) -> None:
    settings = [kv("settings", {"dailyGoal": 3}, "2026-12-14T10:00:00.000Z")]
    client.post("/api/sync", json=body("phone", 0, [attempt("two-sum", localDay="2026-12-14")], settings))
    assert ask(client) == "No streak yet. 2 more problems today start one."
