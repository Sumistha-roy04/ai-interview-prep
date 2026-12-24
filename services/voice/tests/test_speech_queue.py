import asyncio
import threading
import time

import pytest

from app.speech_queue import SpeechQueue

from .fakes import FakeTts


class SlowTts(FakeTts):
    """Makes each sentence only when told to, and notices if two are made at once."""

    def __init__(self):
        super().__init__()
        self.said: list[str] = []
        self.go = threading.Semaphore(0)
        self.busy = threading.Lock()

    def synthesize(self, text, voice=None):
        assert self.busy.acquire(blocking=False), "two sentences at once"
        try:
            self.said.append(text)
            assert self.go.acquire(timeout=5)
            if text == "broken":
                raise RuntimeError("no voice")
            return super().synthesize(text, voice)
        finally:
            self.busy.release()


async def started(tts, n):
    async with asyncio.timeout(5):
        while len(tts.said) < n:
            await asyncio.sleep(0.005)


@pytest.mark.asyncio
async def test_the_sentence_needed_soonest_goes_first():
    q, tts, now = SpeechQueue(), SlowTts(), time.perf_counter()
    tasks = [asyncio.create_task(q.speak(tts, "running", needed_at=0))]
    await started(tts, 1)
    for text, at in (("later", now + 30), ("next", now + 20), ("now", None), ("late", now - 1)):
        tasks.append(asyncio.create_task(q.speak(tts, text, needed_at=at)))
    await asyncio.sleep(0)
    for _ in tasks:
        tts.go.release()
    await asyncio.gather(*tasks)
    assert tts.said == ["running", "late", "now", "next", "later"]


@pytest.mark.asyncio
async def test_interrupted_and_failed_sentences_let_the_others_through():
    q, tts = SpeechQueue(), SlowTts()
    running = asyncio.create_task(q.speak(tts, "running"))
    await started(tts, 1)
    waiting = asyncio.create_task(q.speak(tts, "never said"))
    broken = asyncio.create_task(q.speak(tts, "broken"))
    last = asyncio.create_task(q.speak(tts, "last"))
    await asyncio.sleep(0)
    running.cancel()  # its thread carries on, and nothing may start beside it
    waiting.cancel()
    await asyncio.sleep(0.05)
    assert tts.said == ["running"]
    for _ in range(3):
        tts.go.release()
    done = await asyncio.gather(running, waiting, broken, last, return_exceptions=True)
    assert [type(d).__name__ for d in done] == ["CancelledError", "CancelledError", "RuntimeError", "Speech"]
    assert tts.said == ["running", "broken", "last"]
    tts.go.release()
    await q.speak(tts, "still works")


@pytest.mark.asyncio
async def test_a_sentence_everyone_hears_is_made_once():
    q, tts = SpeechQueue(), FakeTts()
    for _ in range(3):
        await q.speak(tts, "Hi, I'm Maya.", "af_heart")
    await q.speak(tts, "Hi, I'm Maya.", "bf_emma")
    assert tts.voices == ["af_heart", "bf_emma"]
