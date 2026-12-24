"""The voice service with stand-ins for Deepgram and Groq, so a load test costs nothing and hits no quota.

Everything of ours is real: the WebSocket, turn-taking, pacing and speech synthesis. The stand-ins answer after about
as long as the real services were measured to take.
"""

from __future__ import annotations

import asyncio
import itertools
import random
import re
import sys

import numpy as np
import uvicorn

import app.main as main
from app.stt import SttEvent

FIRST_TOKEN_S = (0.4, 0.6)
TOKENS_PER_S = 200
SPEECH_LEVEL = 500  # average sample size that counts as talking
FRAME_S = 0.1
ANSWER = "In my last project I owned the search service and we cut the slowest requests by caching the results"
REPLIES = [
    "<Q1> <R3> Okay, that gives me the picture. Tell me about a time you had to change your plan halfway through a project. What made you change it?",
    "<R3> Got it, so the cache was your idea. How did you decide when an entry was too old to use?",
    "<R4> Mm, makes sense. What did you measure before and after, and which of those numbers surprised you the most?",
    "<R3> Alright. If you had to run that project again, what is the first thing you'd do differently, and why?",
]


class StandInStt:
    """Hears loud audio as words, and a second of silence after them as the end of the turn, as Deepgram is set up."""

    def __init__(self):
        self.events_out: asyncio.Queue[SttEvent] = asyncio.Queue()
        self.heard_s = self.quiet_s = self.time_s = self.last_word_s = 0.0

    async def connect(self) -> None:
        await asyncio.sleep(0.15)

    async def send_audio(self, pcm16: bytes) -> None:
        samples = np.frombuffer(pcm16, dtype=np.int16)
        self.time_s += len(samples) / 16_000
        if len(samples) and np.abs(samples).mean() > SPEECH_LEVEL:
            self.heard_s += len(samples) / 16_000
            self.quiet_s, self.last_word_s = 0.0, self.time_s
            words = ANSWER.split()[: max(1, int(self.heard_s * 2.5))]
            if round(self.heard_s / FRAME_S) % 5 == 0:
                self.events_out.put_nowait(SttEvent("interim", " ".join(words), last_word_end_s=self.last_word_s))
        elif self.heard_s:
            self.quiet_s += len(samples) / 16_000
            if self.quiet_s >= main.settings.endpointing_ms / 1000:
                self.events_out.put_nowait(SttEvent("final", ANSWER, speech_final=True, last_word_end_s=self.last_word_s))
                self.heard_s = 0.0

    async def events(self):
        while True:
            yield await self.events_out.get()

    async def close(self) -> None:
        pass


# Sentences already spoken are kept, so every reply has to say something new or the voice would have nothing to do.
NAMES = ["Asha", "Ben", "Chitra", "Dev", "Elena", "Farhan", "Grace", "Hiro", "Isha", "Jonas", "Kavya", "Liam"]
OPENINGS = itertools.cycle(f"{a} and {b}" for a, b in itertools.permutations(NAMES, 2))


class StandInLlm:
    def __init__(self):
        self.turn = 0

    async def stream(self, _messages):
        marks, words = re.match(r"((?:<\w+> )+)(.*)", REPLIES[self.turn % len(REPLIES)]).groups()
        who = next(OPENINGS)
        reply = f"{marks}{who} asked this too. " + re.sub(r"([.?]) ", rf"\1 For {who}, ", words)
        self.turn += 1
        await asyncio.sleep(random.uniform(*FIRST_TOKEN_S))
        for word in reply.split(" "):
            await asyncio.sleep(1 / TOKENS_PER_S)
            yield word + " "


if __name__ == "__main__":
    main.settings.deepgram_api_key = main.settings.groq_api_key = "stand-in"
    main.settings.max_interviews = main.settings.max_interviews_per_client = 100
    main.make_stt, main.make_llm, main.make_judge = lambda _language: StandInStt(), StandInLlm, lambda: None
    uvicorn.run(main.app, port=int(sys.argv[1]), log_level="warning")
