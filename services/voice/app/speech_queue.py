"""Decides whose sentence is spoken next when several interviews need the voice at once.

One sentence already uses every CPU core, so making several together finishes none of them sooner: with five
interviews, everyone waits for everyone. Here sentences are made one at a time, the one needed soonest first. A
reply's first sentence is needed at once; the next only when the one before has been played.
"""

from __future__ import annotations

import asyncio
import itertools
import threading
import time
from collections import OrderedDict
from concurrent.futures import Future
from queue import PriorityQueue

from .tts import Speech, TtsProvider

KEEP = 48  # the latest sentences, about 300 KB each: greetings and time calls are the same for everyone


class SpeechQueue:
    def __init__(self):
        self._waiting: PriorityQueue[tuple[float, int, Future[Speech], TtsProvider, str, str | None]] = PriorityQueue()
        self._order = itertools.count()
        self._worker: threading.Thread | None = None
        self._kept: OrderedDict[tuple[TtsProvider, str, str | None], Speech] = OrderedDict()

    async def speak(self, tts: TtsProvider, text: str, voice: str | None = None, needed_at: float | None = None) -> Speech:
        """`needed_at` is a time on time.perf_counter(); the default is now, behind anything already late."""
        key = (tts, text, voice)
        if speech := self._kept.get(key):
            self._kept.move_to_end(key)
            return speech
        if self._worker is None:
            self._worker = threading.Thread(target=self._work, name="speech", daemon=True)
            self._worker.start()
        made: Future[Speech] = Future()
        needed_at = time.perf_counter() if needed_at is None else needed_at
        self._waiting.put((needed_at, next(self._order), made, tts, text, voice))
        # An interrupted reply cancels this, which drops the sentence unless it's already being made.
        speech = await asyncio.wrap_future(made)
        self._kept[key] = speech
        if len(self._kept) > KEEP:
            self._kept.popitem(last=False)
        return speech

    def _work(self) -> None:
        while True:
            _, _, made, tts, text, voice = self._waiting.get()
            if not made.set_running_or_notify_cancel():
                continue
            try:
                made.set_result(tts.synthesize(text, voice))
            except Exception as e:
                made.set_exception(e)


speech_queue = SpeechQueue()
