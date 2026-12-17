import asyncio

import numpy as np

from app.stt import SttEvent
from app.timing import estimate_word_timings
from app.tts import Speech, to_wav


class FakeTts:
    name = "fake"

    def __init__(self):
        self.voices = []

    def synthesize(self, text: str, voice: str | None = None) -> Speech:
        self.voices.append(voice)
        sr = 24000
        return Speech(to_wav(np.zeros(sr // 10, dtype=np.float32), sr), sr, estimate_word_timings(text, 100), self.name, 1)


class FakeStt:
    def __init__(self):
        self.audio = []
        self.closed = False
        self.queue: asyncio.Queue[SttEvent] = asyncio.Queue()

    async def send_audio(self, pcm16: bytes) -> None:
        self.audio.append(pcm16)

    async def events(self):
        while True:
            yield await self.queue.get()

    async def close(self) -> None:
        self.closed = True


class FakeLlm:
    """Streams a canned reply token by token; optional delay per token to allow barge-in tests."""

    def __init__(self, reply: str, delay: float = 0.0):
        self.reply = reply
        self.delay = delay
        self.calls: list[list[dict]] = []

    async def stream(self, messages):
        self.calls.append(list(messages))
        for tok in self.reply.split(" "):
            if self.delay:
                await asyncio.sleep(self.delay)
            yield tok + " "
