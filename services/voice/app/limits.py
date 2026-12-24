"""Keeps one visitor, or one runaway script, from using up what every interview shares.

Speech recognition is billed by the minute, the model has a small daily quota, and speech synthesis keeps the CPU
busy. So there are caps on interviews at once, on how often a visitor can start one, on interview minutes a day, and
on what a connection may send. Counts live in this process, which is enough for the one instance this runs as.
"""

from __future__ import annotations

import json
import logging
import time
from collections import Counter
from collections.abc import Callable, Mapping
from datetime import UTC, date, datetime

from fastapi import HTTPException, Request

from .config import settings

log = logging.getLogger("voice.limits")

AUDIO_BYTES_PER_S = 32_000  # 16 kHz, 16 bit, mono
MAX_CLIENTS = 10_000


class Bucket:
    """Allows `burst` at once and `per_s` a second after that."""

    def __init__(self, per_s: float, burst: float, clock: Callable[[], float] = time.monotonic):
        self.per_s, self.burst, self.clock = per_s, burst, clock
        self.left, self.at = burst, clock()

    def take(self, n: float = 1) -> bool:
        now = self.clock()
        self.left = min(self.burst, self.left + (now - self.at) * self.per_s)
        self.at = now
        if self.left < n:
            return False
        self.left -= n
        return True

    @property
    def full(self) -> bool:
        return self.left + (self.clock() - self.at) * self.per_s >= self.burst


class PerClient:
    """One bucket for each visitor. Buckets that have filled up again hold nothing worth remembering."""

    def __init__(self, per_s: float, burst: float, clock: Callable[[], float] = time.monotonic):
        self.per_s, self.burst, self.clock = per_s, burst, clock
        self._buckets: dict[str, Bucket] = {}

    def take(self, client: str | None) -> bool:
        if client is None:
            return True
        bucket = self._buckets.get(client)
        if bucket is None:
            if len(self._buckets) >= MAX_CLIENTS:
                self._buckets = {k: b for k, b in self._buckets.items() if not b.full}
            if len(self._buckets) >= MAX_CLIENTS:
                return False
            bucket = self._buckets[client] = Bucket(self.per_s, self.burst, self.clock)
        return bucket.take()


_warned_about_proxy = False


def client_of(headers: Mapping[str, str], host: str | None) -> str | None:
    """The visitor's address, or None when it can't be told.

    Behind a proxy every connection comes from the proxy, and the real address is in X-Forwarded-For, which a visitor
    can also write to. Only the entries our own proxies added, at the end, count.
    """
    global _warned_about_proxy
    forwarded = [p.strip() for p in headers.get("x-forwarded-for", "").split(",") if p.strip()]
    if settings.trusted_proxies > 0:
        return forwarded[-settings.trusted_proxies] if len(forwarded) >= settings.trusted_proxies else None
    if forwarded:
        # Going by the proxy's address would count all visitors as one and lock them out together.
        if not _warned_about_proxy:
            _warned_about_proxy = True
            log.warning("behind a proxy, but TRUSTED_PROXIES is 0: limits per visitor are off")
        return None
    return host


class Refused(Exception):
    """An interview that can't start now. The message is shown to the visitor."""


class Interviews:
    """How many interviews are running, for whom, and how many minutes they have used today."""

    def __init__(self, clock: Callable[[], float] = time.monotonic, today: Callable[[], date] = lambda: datetime.now(UTC).date()):
        self.clock, self.today = clock, today
        self.running: dict[int, tuple[str | None, float]] = {}
        self.starts = PerClient(settings.interview_starts_per_hour / 3600, settings.interview_starts_per_hour, clock)
        self._next = 0
        self._day = today()
        self._used_s = 0.0

    def used_minutes(self) -> float:
        """Today's finished interviews plus the running ones so far. An interview across midnight counts for the new day."""
        if self.today() != self._day:
            self._day, self._used_s = self.today(), 0.0
        now = self.clock()
        return (self._used_s + sum(now - started for _, started in self.running.values())) / 60

    @property
    def day_is_spent(self) -> bool:
        return self.used_minutes() >= settings.daily_interview_minutes

    def add(self, seconds: float) -> None:
        """Speech recognition used outside an interview with the AI, by two people practising together."""
        self.used_minutes()  # moves to the new day first, if there is one
        self._used_s += seconds

    def open(self, client: str | None) -> int:
        """Takes a place. Every place must be given back with close()."""
        if len(self.running) >= settings.max_interviews:
            raise Refused("Every interviewer is busy right now. Try again in a few minutes.")
        if self.day_is_spent:
            raise Refused("Today's live interview time is used up. It starts again tomorrow.")
        if client is not None and Counter(c for c, _ in self.running.values())[client] >= settings.max_interviews_per_client:
            raise Refused("You already have an interview open. Close it, then join again.")
        if not self.starts.take(client):
            raise Refused("You've started a lot of interviews in a short time. Take a break and try again later.")
        self._next += 1
        self.running[self._next] = (client, self.clock())
        return self._next

    def close(self, place: int) -> None:
        got = self.running.pop(place, None)
        if got:
            self._used_s += self.clock() - got[1]


interviews = Interviews()
_tts = PerClient(per_s=0.5, burst=30)  # the scripted demo asks for one short line at a time


def limit_tts(request: Request) -> None:
    if not _tts.take(client_of(request.headers, request.client.host if request.client else None)):
        raise HTTPException(status_code=429, detail="too many requests", headers={"Retry-After": "10"})


def control_message(text: str) -> dict | None:
    """A JSON message from the browser, or None if it isn't one."""
    try:
        data = json.loads(text)
    except (ValueError, RecursionError):
        return None
    return data if isinstance(data, dict) else None


class ClientMessages:
    """What one connection may send. The room stays far below all of this."""

    def __init__(self, clock: Callable[[], float] = time.monotonic):
        # Real time plus a margin for clock drift, and a few seconds that pile up when a network stalls.
        self._audio = Bucket(AUDIO_BYTES_PER_S * 1.25, AUDIO_BYTES_PER_S * 15, clock)
        self._messages = Bucket(20, 200, clock)
        self._answers = Bucket(1 / 3, 10, clock)  # each one costs a request to the model
        self.dropped_audio = False

    def audio(self, size: int) -> bool:
        if self._audio.take(size):
            return True
        if not self.dropped_audio:
            self.dropped_audio = True
            log.warning("dropping audio that arrives faster than anyone can speak")
        return False

    def message(self) -> bool:
        return self._messages.take()

    def answer(self) -> bool:
        return self._answers.take()
