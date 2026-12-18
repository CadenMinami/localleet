"""Speech to text for interviewer mode: the status and transcribe routes, plus Whisper itself."""
import importlib.util
import logging
import os
import subprocess
import wave
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from leetlocal_server.app import create_app
from leetlocal_server.config import Settings
from leetlocal_server.interview.stt import Transcriber, WhisperTranscriber

OCTET = {"Content-Type": "application/octet-stream"}


class FakeTranscriber:
    """Stands in for Whisper: remembers what it was given and answers with a set string."""

    def __init__(self, text: str = "hello", available: bool = True) -> None:
        self.text = text
        self.is_available = available
        self.seen: list[np.ndarray] = []

    def available(self) -> bool:
        return self.is_available

    def transcribe(self, audio: np.ndarray) -> str:
        self.seen.append(audio)
        return self.text


def client_with(transcriber: Transcriber, tmp_path: Path) -> Iterator[TestClient]:
    settings = Settings(db_path=tmp_path / "t.db", web_dist=tmp_path / "dist")
    app = create_app(settings, transcriber=transcriber)
    with TestClient(app) as c:
        yield c


def post_audio(transcriber: Transcriber, tmp_path: Path, body: bytes) -> Any:
    for c in client_with(transcriber, tmp_path):
        return c.post("/api/interview/transcribe", content=body, headers=OCTET)


def test_status_reports_speech_and_model(tmp_path: Path) -> None:
    for c in client_with(FakeTranscriber(), tmp_path):
        r = c.get("/api/interview/status")
        assert r.status_code == 200
        assert r.json() == {"speech": True, "model": "gemma4:26b"}


def test_transcribe_returns_text(tmp_path: Path) -> None:
    fake = FakeTranscriber("hello")
    r = post_audio(fake, tmp_path, np.zeros(16000, np.float32).tobytes())
    assert r.status_code == 200
    assert r.json() == {"text": "hello"}
    assert len(fake.seen) == 1
    assert len(fake.seen[0]) == 16000 and fake.seen[0].dtype == np.float32


def test_transcribe_rejects_odd_length(tmp_path: Path) -> None:
    fake = FakeTranscriber()
    r = post_audio(fake, tmp_path, b"\x00" * 5)
    assert r.status_code == 400
    assert r.json() == {"error": "bad_audio"}
    assert fake.seen == []


def test_transcribe_rejects_empty(tmp_path: Path) -> None:
    r = post_audio(FakeTranscriber(), tmp_path, b"")
    assert r.status_code == 400
    assert r.json() == {"error": "bad_audio"}


def test_transcribe_too_long_is_413(tmp_path: Path) -> None:
    fake = FakeTranscriber()
    r = post_audio(fake, tmp_path, np.zeros(480_001, np.float32).tobytes())
    assert r.status_code == 413
    assert fake.seen == []


def test_transcribe_unavailable_is_503(tmp_path: Path) -> None:
    r = post_audio(FakeTranscriber(available=False), tmp_path, np.zeros(16000, np.float32).tobytes())
    assert r.status_code == 503
    assert r.json() == {"error": "speech_unavailable"}


def test_hallucination_dropped(tmp_path: Path) -> None:
    r = post_audio(FakeTranscriber(" Thank you. "), tmp_path, np.zeros(16000, np.float32).tobytes())
    assert r.status_code == 200
    assert r.json() == {"text": ""}


class BrokenTranscriber(FakeTranscriber):
    """Says it's available, then fails, like Whisper with no cached model and no internet."""

    def transcribe(self, audio: np.ndarray) -> str:
        raise RuntimeError("model download failed")


def test_transcribe_failure_is_503(tmp_path: Path) -> None:
    r = post_audio(BrokenTranscriber(), tmp_path, np.zeros(16000, np.float32).tobytes())
    assert r.status_code == 503
    assert r.json() == {"error": "speech_failed"}


def test_transcribe_failure_is_logged_without_the_audio(tmp_path: Path, caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.ERROR, logger="leetlocal_server.interview.routes"):
        post_audio(BrokenTranscriber(), tmp_path, np.zeros(16000, np.float32).tobytes())
    records = [r for r in caplog.records if r.name == "leetlocal_server.interview.routes"]
    assert [r.getMessage() for r in records] == ["whisper failed"]
    assert records[0].exc_info is not None


def test_whisper_available_false_without_package(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(importlib.util, "find_spec", lambda name, *a, **k: None)
    assert WhisperTranscriber().available() is False


@pytest.mark.skipif(os.environ.get("LEETLOCAL_SPEECH_TESTS") != "1", reason="set LEETLOCAL_SPEECH_TESTS=1 to run real Whisper")
def test_real_whisper_hears_hash_map(tmp_path: Path) -> None:
    wav_path = tmp_path / "speech.wav"
    subprocess.run(["say", "-o", str(wav_path), "--data-format=LEI16@16000", "I will use a hash map"], check=True)
    with wave.open(str(wav_path), "rb") as w:
        frames = w.readframes(w.getnframes())
    # 16-bit samples scaled into -1..1, the same float32 form the app sends.
    audio = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
    text = WhisperTranscriber().transcribe(audio)
    assert "hash map" in text.lower()
