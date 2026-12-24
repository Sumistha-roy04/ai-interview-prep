"""Streaming speech-to-text with Deepgram Nova-3 over WebSocket."""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Protocol
from urllib.parse import urlencode

import websockets

log = logging.getLogger(__name__)


@dataclass
class SttEvent:
    kind: str  # "interim" | "final" | "speech_started" | "utterance_end" | "reconnected"
    text: str = ""
    speech_final: bool = False
    last_word_end_s: float | None = None
    words: list[tuple[float, float]] = field(default_factory=list)  # when each word starts and ends, in stream seconds
    filler_count: int = 0


class SttStream(Protocol):
    async def send_audio(self, pcm16: bytes) -> None: ...
    def events(self) -> AsyncIterator[SttEvent]: ...
    async def close(self) -> None: ...


FILLERS = {"um", "uh", "uhm", "mhm", "hmm", "er", "ah", "उम", "उम्म", "अम्म", "हम्म", "अं"}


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
        words=[(w["start"], w["end"]) for w in words if "start" in w and "end" in w],
        filler_count=sum(1 for w in words if w.get("word", "").lower() in FILLERS),
    )


class DeepgramStream:
    """One Deepgram stream per interview, reconnected transparently if Deepgram or the network drops it.

    After a reconnect Deepgram's timestamps start again from zero, so a `reconnected` event tells the
    session to re-anchor its clock.
    """

    MAX_RECONNECTS = 5

    def __init__(self, api_key: str, model: str, endpointing_ms: int, utterance_end_ms: int, connector=None, language: str = "en"):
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
            "language": language,
        }
        self.ws = None
        self._keepalive: asyncio.Task | None = None
        self._closing = False
        self._connector = connector or self._open
        self.reconnects = 0

    async def _open(self):
        url = "wss://api.deepgram.com/v1/listen?" + urlencode(self.params)
        return await websockets.connect(url, additional_headers={"Authorization": f"Token {self.api_key}"})

    async def connect(self) -> None:
        self.ws = await self._connector()
        if self._keepalive:
            self._keepalive.cancel()
        self._keepalive = asyncio.create_task(self._keep_alive(self.ws))

    async def _keep_alive(self, ws) -> None:
        # Deepgram closes idle streams after ~10 s without audio (e.g. while the mic is muted).
        try:
            while True:
                await asyncio.sleep(5)
                await ws.send(json.dumps({"type": "KeepAlive"}))
        except websockets.ConnectionClosed:
            pass

    async def send_audio(self, pcm16: bytes) -> None:
        ws = self.ws
        if ws is None:
            return
        try:
            await ws.send(pcm16)
        except websockets.ConnectionClosed:
            pass  # events() notices the drop and reconnects; a few dropped frames are fine

    async def events(self) -> AsyncIterator[SttEvent]:
        while True:
            ws = self.ws
            reason = "stream ended"
            try:
                async for raw in ws:
                    if isinstance(raw, bytes):
                        continue
                    msg = json.loads(raw)
                    if msg.get("type") == "Error":
                        log.warning("deepgram error message: %s", msg)
                    ev = parse_message(msg)
                    if ev:
                        yield ev
            except websockets.ConnectionClosed as e:
                reason = f"closed {e.rcvd.code if e.rcvd else '?'} {e.rcvd.reason if e.rcvd else ''}".strip()
            if self._closing:
                return
            if self.reconnects >= self.MAX_RECONNECTS:
                log.error("deepgram stream lost (%s); giving up after %d reconnects", reason, self.reconnects)
                return
            self.reconnects += 1
            log.warning("deepgram stream lost (%s); reconnecting (%d)", reason, self.reconnects)
            try:
                await self.connect()
            except Exception:
                log.exception("deepgram reconnect failed")
                await asyncio.sleep(1)
                continue
            yield SttEvent("reconnected")

    async def close(self) -> None:
        self._closing = True
        if self._keepalive:
            self._keepalive.cancel()
        if self.ws:
            try:
                await self.ws.send(json.dumps({"type": "CloseStream"}))
            except websockets.ConnectionClosed:
                pass
            finally:
                await self.ws.close()
