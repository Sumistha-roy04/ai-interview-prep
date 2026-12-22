from app.stt import parse_message


def test_parses_results_with_word_timing_and_fillers():
    msg = {
        "type": "Results",
        "is_final": True,
        "speech_final": True,
        "channel": {"alternatives": [{"transcript": "um I built a chat app", "words": [
            {"word": "um", "start": 0.1, "end": 0.3}, {"word": "app", "start": 1.0, "end": 1.4}]}]},
    }
    ev = parse_message(msg)
    assert (ev.kind, ev.text, ev.speech_final, ev.last_word_end_s, ev.filler_count) == ("final", "um I built a chat app", True, 1.4, 1)


def test_parses_interim_vad_and_utterance_end():
    assert parse_message({"type": "Results", "is_final": False, "channel": {"alternatives": [{"transcript": "hi"}]}}).kind == "interim"
    assert parse_message({"type": "SpeechStarted", "timestamp": 0.5}).kind == "speech_started"
    ev = parse_message({"type": "UtteranceEnd", "last_word_end": 2.5})
    assert (ev.kind, ev.last_word_end_s) == ("utterance_end", 2.5)
    assert parse_message({"type": "Metadata"}) is None


import asyncio
import json

import pytest
import websockets
from websockets.frames import Close

from app.stt import DeepgramStream


class FakeDeepgramWs:
    """Plays some messages, then drops like a real connection would."""

    def __init__(self, messages, drop=True):
        self.messages = [json.dumps(m) for m in messages]
        self.drop = drop
        self.sent = []

    def __aiter__(self):
        return self._iter()

    async def _iter(self):
        for m in self.messages:
            yield m
        if self.drop:
            raise websockets.ConnectionClosedError(Close(1011, "net timeout"), None)

    async def send(self, data):
        self.sent.append(data)

    async def close(self):
        pass


def result(text):
    return {"type": "Results", "is_final": True, "speech_final": True, "channel": {"alternatives": [{"transcript": text}]}}


@pytest.mark.asyncio
async def test_reconnects_when_deepgram_drops_the_stream():
    conns = [FakeDeepgramWs([result("first answer")]), FakeDeepgramWs([result("second answer")], drop=False)]
    stream = DeepgramStream("k", "nova-3", 700, 1000, connector=lambda: _ret(conns.pop(0)))
    await stream.connect()
    events = []
    async for ev in stream.events():
        events.append((ev.kind, ev.text))
        if len(events) == 3:
            stream._closing = True
    assert events == [("final", "first answer"), ("reconnected", ""), ("final", "second answer")]
    assert stream.reconnects == 1
    await stream.close()


async def _ret(x):
    return x
