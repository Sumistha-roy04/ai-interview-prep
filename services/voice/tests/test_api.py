import base64

import numpy as np
import pytest
from fastapi.testclient import TestClient

import app.main as main
from app.timing import estimate_word_timings
from app.tts import Speech, to_wav


class FakeProvider:
    name = "fake"

    def synthesize(self, text: str, voice: str | None = None) -> Speech:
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


def test_session_rejects_unknown_origin(client):
    from starlette.websockets import WebSocketDisconnect

    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/session", headers={"origin": "https://evil.example"}) as ws:
            ws.receive_json()


def test_session_reports_not_live_without_keys(client, monkeypatch):
    monkeypatch.setattr(main.settings, "deepgram_api_key", "")
    with client.websocket_connect("/session", headers={"origin": "http://localhost:3000"}) as ws:
        assert ws.receive_json() == {"type": "ready", "live": False}


def test_plan_preview(client):
    body = client.get("/plan", params={"company": "google", "round": "system_design", "seed": 3}).json()
    assert body["round"] == "system_design" and len(body["questions"]) == 1
    assert "notes" not in body["questions"][0]  # hints and solutions never leave the server
    assert client.get("/plan", params={"company": "nope"}).status_code == 422


def test_session_rejects_an_unknown_interviewer_style(client, monkeypatch):
    monkeypatch.setattr(main.settings, "deepgram_api_key", "x")
    monkeypatch.setattr(main.settings, "groq_api_key", "x")
    with client.websocket_connect("/session?persona=evil", headers={"origin": "http://localhost:3000"}) as ws:
        assert ws.receive_json() == {"type": "error", "message": "unknown interviewer style: evil"}
