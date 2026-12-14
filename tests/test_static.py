"""The Mac serves the built app, with unknown page paths falling back to it, but never for /api."""
from pathlib import Path

from fastapi.testclient import TestClient

from leetlocal_server.app import create_app
from leetlocal_server.config import Settings


def _client(tmp_path: Path) -> TestClient:
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><title>leetlocal</title>")
    (dist / "assets" / "app.js").write_text("console.log(1)")
    (dist / "sw.js").write_text("// service worker")
    return TestClient(create_app(Settings(db_path=tmp_path / "t.db", web_dist=dist)))


def test_root_serves_the_built_index(tmp_path: Path) -> None:
    with _client(tmp_path) as c:
        r = c.get("/")
        assert r.status_code == 200 and "leetlocal" in r.text


def test_files_are_served_and_unknown_paths_fall_back_to_index(tmp_path: Path) -> None:
    with _client(tmp_path) as c:
        assert c.get("/assets/app.js").text == "console.log(1)"
        r = c.get("/solve/x")
        assert r.status_code == 200 and "leetlocal" in r.text


def test_unknown_api_path_is_404_not_index(tmp_path: Path) -> None:
    with _client(tmp_path) as c:
        r = c.get("/api/nope")
        assert r.status_code == 404 and "leetlocal" not in r.text


def test_index_and_service_worker_are_never_cached(tmp_path: Path) -> None:
    with _client(tmp_path) as c:
        assert c.get("/").headers["cache-control"] == "no-cache"
        assert c.get("/sw.js").headers["cache-control"] == "no-cache"


def test_paths_cannot_escape_the_dist_folder(tmp_path: Path) -> None:
    (tmp_path / "secret.txt").write_text("private")
    with _client(tmp_path) as c:
        assert "private" not in c.get("/../secret.txt").text
        assert "private" not in c.get("/%2e%2e/secret.txt").text


def test_no_build_yet_gives_a_clear_message(tmp_path: Path) -> None:
    with TestClient(create_app(Settings(db_path=tmp_path / "t.db", web_dist=tmp_path / "missing"))) as c:
        r = c.get("/")
        assert r.status_code == 503 and "make build" in r.text
