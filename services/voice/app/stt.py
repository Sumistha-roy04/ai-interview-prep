"""Streaming speech-to-text with Deepgram Nova-3 over WebSocket."""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Protocol
from urllib.parse import urlencode

import websockets

log = logging.getLogger(__name__)


@dataclass
class SttEvent:
    kind: str  # "interim" | "final" | "speech_started" | "utterance_end"
    text: str = ""
    speech_final: bool = False
    last_word_end_s: float | None = None
    filler_count: int = 0


class SttStream(Protocol):
    async def send_audio(self, pcm16: bytes) -> None: ...
    def events(self) -> AsyncIterator[SttEvent]: ...
    async def close(self) -> None: ...


FILLERS = {"um", "uh", "uhm", "mhm", "hmm", "er", "ah"}


def parse_message(msg: dict) -> SttEvent | None:
    t = msg.get("type")
    if t == "SpeechStarted":
        return SttEvent("speech_started")
    if t == "UtteranceEnd":
        return SttEvent("utterance_end", last_word_end_s=msg.get("last_word_end"))
    if t != "Results":
        return None
    alt = (msg.get("channel", {}).get("alternatives") or [{}])[0]
    text = alt.get("transcript", "").strip()
    words = alt.get("words") or []
    return SttEvent(
        "final" if msg.get("is_final") else "interim",
        text=text,
        speech_final=bool(msg.get("speech_final")),
        last_word_end_s=words[-1]["end"] if words else None,
        filler_count=sum(1 for w in words if w.get("word", "").lower() in FILLERS),
    )


class DeepgramStream:
    def __init__(self, api_key: str, model: str, endpointing_ms: int, utterance_end_ms: int):
        self.api_key = api_key
        self.params = {
            "model": model,
            "encoding": "linear16",
            "sample_rate": 16000,
            "channels": 1,
            "interim_results": "true",
            "endpointing": endpointing_ms,
            "utterance_end_ms": utterance_end_ms,
            "vad_events": "true",
            "smart_format": "true",
            "filler_words": "true",
            "language": "en",
        }
        self.ws = None
        self._keepalive: asyncio.Task | None = None

    async def connect(self) -> None:
        url = "wss://api.deepgram.com/v1/listen?" + urlencode(self.params)
        self.ws = await websockets.connect(url, additional_headers={"Authorization": f"Token {self.api_key}"})
        self._keepalive = asyncio.create_task(self._keep_alive())

    async def _keep_alive(self) -> None:
        # Deepgram closes idle streams after ~10 s without audio (e.g. while the mic is muted).
        while True:
            await asyncio.sleep(5)
            await self.ws.send(json.dumps({"type": "KeepAlive"}))

    async def send_audio(self, pcm16: bytes) -> None:
        await self.ws.send(pcm16)

    async def events(self) -> AsyncIterator[SttEvent]:
        async for raw in self.ws:
            if isinstance(raw, bytes):
                continue
            ev = parse_message(json.loads(raw))
            if ev:
                yield ev

    async def close(self) -> None:
        if self._keepalive:
            self._keepalive.cancel()
        if self.ws:
            try:
                await self.ws.send(json.dumps({"type": "CloseStream"}))
            finally:
                await self.ws.close()
