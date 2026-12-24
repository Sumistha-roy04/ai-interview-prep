"""Pauses in how the candidate speaks, from the times speech recognition gives each word."""

from __future__ import annotations

from .stt import SttEvent

PAUSE_S = 0.6  # shorter gaps are the ordinary space between phrases


class PauseTracker:
    """Fed every final transcript of a turn; `finish` closes the turn and says how it went.

    A silence of a second or more ends the turn, so these are the pauses inside an answer. The wait before it is
    counted from when the interviewer stopped speaking.
    """

    def __init__(self) -> None:
        self.asked_at: float | None = None  # on the session's clock
        self._pauses: list[int] = []
        self._wait_ms: int | None = None
        self._last_end: float | None = None  # in stream seconds

    def asked(self, now: float) -> None:
        self.asked_at = now

    def heard(self, ev: SttEvent, stream_start: float | None) -> None:
        """`stream_start`: when the stream's clock was at zero, on the session's clock."""
        for start, end in ev.words:
            if self._last_end is not None:
                if start - self._last_end >= PAUSE_S:
                    self._pauses.append(round((start - self._last_end) * 1000))
            elif self.asked_at is not None and stream_start is not None:
                # Before the interviewer finished means they were talked over, which isn't a wait.
                wait = stream_start + start - self.asked_at
                self._wait_ms = round(wait * 1000) if wait >= 0 else None
            self._last_end = end

    def stream_restarted(self) -> None:
        self._last_end = None
        self.asked_at = None  # the gap includes the reconnection, so it says nothing about the candidate

    def finish(self) -> dict | None:
        """None when nothing was spoken, such as a typed answer."""
        spoke = self._last_end is not None
        out = {"pauses_ms": self._pauses, "wait_ms": self._wait_ms} if spoke else None
        self.asked_at = self._wait_ms = self._last_end = None
        self._pauses = []
        return out
