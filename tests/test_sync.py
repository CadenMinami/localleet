"""Sync keeps the union of every device's attempts; for drafts and notes the newest edit wins."""
from fastapi.testclient import TestClient

from conftest import attempt, body, kv


def test_health(client: TestClient) -> None:
    assert client.get("/api/health").json() == {"ok": True}


def test_two_offline_devices_both_keep_their_attempts(client: TestClient) -> None:
    a, b = attempt("two-sum", device="laptop"), attempt("two-sum", device="phone")
    client.post("/api/sync", json=body("laptop", 0, [a]))
    got_b = client.post("/api/sync", json=body("phone", 0, [b])).json()
    got_a = client.post("/api/sync", json=body("laptop", 1, [])).json()
    assert {x["id"] for x in got_b["attempts"]} == {a["id"], b["id"]}
    assert [x["id"] for x in got_a["attempts"]] == [b["id"]]


def test_resending_an_attempt_does_not_duplicate(client: TestClient) -> None:
    a = attempt("two-sum")
    client.post("/api/sync", json=body("laptop", 0, [a]))
    client.post("/api/sync", json=body("laptop", 0, [a]))
    everything = client.post("/api/sync", json=body("phone", 0, [])).json()
    assert [x["id"] for x in everything["attempts"]] == [a["id"]]


def test_kv_newer_edit_wins_regardless_of_arrival_order(client: TestClient) -> None:
    newer = kv("notes:two-sum", "use a map", "2026-12-13T10:00:05.000Z")
    older = kv("notes:two-sum", "brute force", "2026-12-13T10:00:01.000Z")
    client.post("/api/sync", json=body("phone", 0, [], [newer]))
    client.post("/api/sync", json=body("laptop", 0, [], [older]))
    got = client.post("/api/sync", json=body("tablet", 0, [])).json()
    assert got["kv"] == [newer]


def test_cursor_returns_only_new_rows(client: TestClient) -> None:
    first = client.post("/api/sync", json=body("laptop", 0, [attempt("a")], [kv("draft:a", "x", "2026-12-13T00:00:00.000Z")])).json()
    assert len(first["attempts"]) == 1 and len(first["kv"]) == 1
    again = client.post("/api/sync", json=body("laptop", first["cursor"], [])).json()
    assert again == {"cursor": first["cursor"], "attempts": [], "kv": []}


def test_kv_update_moves_past_the_cursor(client: TestClient) -> None:
    first = client.post("/api/sync", json=body("laptop", 0, [], [kv("draft:a", "x", "2026-12-13T00:00:00.000Z")])).json()
    client.post("/api/sync", json=body("phone", 0, [], [kv("draft:a", "y", "2026-12-13T00:00:09.000Z")]))
    got = client.post("/api/sync", json=body("laptop", first["cursor"], [])).json()
    assert [r["value"] for r in got["kv"]] == ["y"]


def test_malformed_attempt_is_rejected_and_nothing_is_stored(client: TestClient) -> None:
    bad = attempt("a", rating="amazing")
    assert client.post("/api/sync", json=body("laptop", 0, [attempt("ok"), bad])).status_code == 422
    assert client.post("/api/sync", json=body("phone", 0, [])).json()["attempts"] == []


def test_data_survives_a_server_restart(settings) -> None:
    from leetlocal_server.app import create_app
    a = attempt("a")
    with TestClient(create_app(settings)) as c:
        c.post("/api/sync", json=body("laptop", 0, [a]))
    with TestClient(create_app(settings)) as c:
        assert [x["id"] for x in c.post("/api/sync", json=body("phone", 0, [])).json()["attempts"]] == [a["id"]]


def test_overlapping_syncs_never_lose_or_skip_records(client: TestClient) -> None:
    """Phone and laptop retrying at the same moment: every request succeeds, every attempt
    is stored, and a device that follows its cursor ends up with all of them."""
    from concurrent.futures import ThreadPoolExecutor

    sent: list[str] = []

    def one_sync(i: int) -> int:
        a = attempt("two-sum", device=f"d{i % 4}")
        sent.append(a["id"])
        return client.post("/api/sync", json=body(f"d{i % 4}", 0, [a])).status_code

    with ThreadPoolExecutor(max_workers=8) as pool:
        codes = list(pool.map(one_sync, range(120)))
    assert codes == [200] * 120

    seen: set[str] = set()
    cursor = 0
    while True:
        reply = client.post("/api/sync", json=body("reader", cursor, [])).json()
        seen |= {a["id"] for a in reply["attempts"]}
        if reply["cursor"] == cursor:
            break
        cursor = reply["cursor"]
    assert seen == set(sent)
