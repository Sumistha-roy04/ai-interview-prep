import base64

import numpy as np
import pytest
from fastapi.testclient import TestClient

import app.main as main
from app.timing import estimate_word_timings
from app.tts import Speech, to_wav


class FakeProvider:
    name = "fake"

    def synthesize(self, text: str) -> Speech:
        sr = 24000
        return Speech(to_wav(np.zeros(sr, dtype=np.float32), sr), sr, estimate_word_timings(text, 1000), self.name, 1)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(main, "_provider", FakeProvider())
    return TestClient(main.app)


def test_health(client):
    assert client.get("/health").json()["status"] == "ok"


def test_tts_returns_wav_and_timings(client):
    body = client.post("/tts", json={"text": "Tell me about yourself."}).json()
    assert base64.b64decode(body["audio_b64"])[:4] == b"RIFF"
    assert body["words"] == ["Tell", "me", "about", "yourself."]
    assert len(body["wtimes"]) == 4 and body["provider"] == "fake"


@pytest.mark.parametrize("text", ["", "x" * 601])
def test_tts_rejects_bad_length(client, text):
    assert client.post("/tts", json={"text": text}).status_code == 422


def test_tts_rejects_whitespace_only(client):
    assert client.post("/tts", json={"text": "   "}).status_code == 422
