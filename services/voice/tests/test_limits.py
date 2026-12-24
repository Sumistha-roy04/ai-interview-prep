import json
from datetime import date

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

import app.limits as limits
import app.main as main
from app.limits import Bucket, ClientMessages, Interviews, PerClient, Refused, client_of

from .fakes import FakeLlm, FakeStt, FakeTts

ORIGIN = {"origin": "http://localhost:3000"}


class Clock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


def test_a_bucket_allows_a_burst_then_a_steady_rate():
    clock = Clock()
    b = Bucket(per_s=1, burst=3, clock=clock)
    assert [b.take() for _ in range(4)] == [True, True, True, False]
    clock.now = 2
    assert [b.take() for _ in range(3)] == [True, True, False]


def test_visitors_do_not_use_up_each_others_allowance():
    p = PerClient(per_s=0, burst=1, clock=Clock())
    assert p.take("a") and not p.take("a") and p.take("b")


def test_visitors_are_forgotten_once_their_allowance_is_back(monkeypatch):
    monkeypatch.setattr(limits, "MAX_CLIENTS", 2)
    clock = Clock()
    p = PerClient(per_s=1, burst=1, clock=clock)
    assert p.take("a") and p.take("b") and not p.take("c")
    clock.now = 5
    assert p.take("c") and len(p._buckets) == 1


def test_the_visitors_address_cannot_be_forged(monkeypatch):
    forged = {"x-forwarded-for": "1.1.1.1, 9.9.9.9"}
    assert client_of({}, "5.5.5.5") == "5.5.5.5"
    assert client_of(forged, "10.0.0.1") is None  # the proxy isn't declared, so nobody can be told apart
    monkeypatch.setattr(main.settings, "trusted_proxies", 1)
    assert client_of(forged, "10.0.0.1") == "9.9.9.9"
    assert client_of({}, "10.0.0.1") is None


def interviews(monkeypatch, **changes):
    for k, v in changes.items():
        monkeypatch.setattr(main.settings, k, v)
    clock, day = Clock(), [date(2027, 1, 1)]
    return Interviews(clock, lambda: day[0]), clock, day


def test_interviews_are_capped_overall_and_per_visitor(monkeypatch):
    i, _, _ = interviews(monkeypatch, max_interviews=3, max_interviews_per_client=2)
    first = i.open("a")
    i.open("a")
    with pytest.raises(Refused, match="already have an interview open"):
        i.open("a")
    i.open("b")
    with pytest.raises(Refused, match="busy"):
        i.open("c")
    i.close(first)
    i.close(first)  # twice is harmless
    i.open("c")


def test_minutes_run_out_for_the_day_and_come_back(monkeypatch):
    i, clock, day = interviews(monkeypatch, daily_interview_minutes=10)
    place = i.open("a")
    clock.now = 11 * 60
    with pytest.raises(Refused, match="used up"):  # counts while it's still running
        i.open("b")
    i.close(place)
    with pytest.raises(Refused, match="used up"):
        i.open("b")
    day[0] = date(2027, 1, 2)
    i.open("b")


def test_starting_over_and_over_is_refused(monkeypatch):
    i, clock, _ = interviews(monkeypatch, interview_starts_per_hour=2)
    for _ in range(2):
        i.close(i.open("a"))
    with pytest.raises(Refused, match="a lot of interviews"):
        i.open("a")
    clock.now = 1800
    i.open("a")


def test_audio_may_not_arrive_faster_than_speech():
    clock = Clock()
    m = ClientMessages(clock)
    second = 32_000
    assert all(m.audio(second) for _ in range(15)) and not m.audio(second)
    for t in range(1, 600):  # a normal ten-minute interview is never touched
        clock.now = t
        assert m.audio(second)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(main, "_provider", FakeTts())
    monkeypatch.setattr(main.settings, "deepgram_api_key", "x")
    monkeypatch.setattr(main.settings, "groq_api_key", "x")
    monkeypatch.setattr(main, "interviews", Interviews())
    stt = FakeStt()
    stt.connect = lambda: _done()
    monkeypatch.setattr(main, "make_stt", lambda _language: stt)
    monkeypatch.setattr(main, "make_llm", lambda: FakeLlm("Okay. And then?"))
    monkeypatch.setattr(main, "make_judge", lambda: None)
    c = TestClient(main.app)
    c.stt = stt
    return c


async def _done():
    return None


def until(ws, kind: str) -> dict:
    while (msg := ws.receive_json())["type"] != kind:
        pass
    return msg


def test_a_full_house_is_explained_and_the_place_is_given_back(client, monkeypatch):
    monkeypatch.setattr(main.settings, "max_interviews", 1)
    with client.websocket_connect("/session", headers=ORIGIN) as ws:
        assert until(ws, "ready")["live"] is True
        with client.websocket_connect("/session", headers=ORIGIN) as second:
            msg = second.receive_json()
            assert msg["live"] is False and "busy" in msg["reason"]
    assert client.stt.closed
    with client.websocket_connect("/session", headers=ORIGIN) as ws:
        assert until(ws, "ready")["live"] is True


@pytest.mark.parametrize("junk", ["not json", "[]", "7", "null", "[" * 100_000, json.dumps({"type": "code", "language": [], "code": "x"}),
                                  json.dumps({"type": "board", "board": 3}), json.dumps({"type": {}})])
def test_a_malformed_message_does_not_end_the_interview(client, junk):
    with client.websocket_connect("/session?round=coding", headers=ORIGIN) as ws:
        until(ws, "reply_done")
        ws.send_text(junk)
        ws.send_json({"type": "text_answer", "text": "I'm a student."})
        assert until(ws, "turn_end")["text"] == "I'm a student."


def test_a_flood_of_messages_ends_the_connection(client):
    with client.websocket_connect("/session", headers=ORIGIN) as ws:
        until(ws, "reply_done")
        for _ in range(260):
            ws.send_json({"type": "playback_done"})
        with pytest.raises(WebSocketDisconnect):
            while True:
                ws.receive_json()


def test_speech_requests_are_limited(client, monkeypatch):
    monkeypatch.setattr(limits, "_tts", PerClient(per_s=0, burst=2))
    codes = [client.post("/tts", json={"text": "Hello."}).status_code for _ in range(3)]
    assert codes == [200, 200, 429]


def test_a_quick_interview_is_five_minutes_with_two_questions(client):
    with client.websocket_connect("/session?round=behavioral&quick=1", headers=ORIGIN) as ws:
        ready = until(ws, "ready")
        assert ready["minutes"] == 5 and len(ready["questions"]) == 2
    with client.websocket_connect("/session?round=coding&quick=1", headers=ORIGIN) as ws:
        assert ws.receive_json()["type"] == "error"
