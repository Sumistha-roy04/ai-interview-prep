"""Keeps the interview on schedule, the way a real interviewer watches the clock.

The model marks progress with tags (<Q1>, <Q2>, ... <QA>). From those and the clock, the pacer writes a short
private note before every reply: where we are, how long it has taken, and what to do next.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

TAG_RE = re.compile(r"[<\[]\s*(Q\s*\d+|QA|H|R\s*[1-5])\s*[>\]]", re.IGNORECASE)

WARMUP_REPLIES = 2  # acknowledge the intro, at most one question about it, then the first main question
QA_REPLIES = 2  # answer one or two of the candidate's questions, then close


def strip_tags(text: str) -> tuple[str, list[str]]:
    """Remove progress and rating tags. Returns (clean text, tags found, normalised like "Q2", "QA", "R4" or "H")."""
    tags = [re.sub(r"\s+", "", m.group(1)).upper() for m in TAG_RE.finditer(text)]
    return re.sub(r"\s{2,}", " ", TAG_RE.sub("", text)).strip(), tags


def _mmss(seconds: float) -> str:
    s = max(0, int(seconds))
    return f"{s // 60}:{s % 60:02d}"


# What a real interviewer checks right after presenting a question, by round.
FIRST_FOLLOW_UP = {
    "system_design": (
        "If they went straight into components without asking about requirements or scale, stop them politely "
        "now and ask what requirements and scale they're designing for."
    ),
    "coding": (
        "If they started solving without clarifying inputs, constraints or edge cases, let them continue, but "
        "ask about edge cases later."
    ),
}


@dataclass
class Pacer:
    n_questions: int
    minutes: float
    started_at: float
    round_type: str = "behavioral"
    phase: str = "warmup"  # "warmup", "Q1".."Qn", "QA"
    phase_started: float = 0.0
    replies_in_phase: int = 0

    def __post_init__(self) -> None:
        self.phase_started = self.started_at
        total = self.minutes * 60
        self.warmup_s = min(90.0, total * 0.12)
        self.qa_s = min(120.0, total * 0.15)
        self.question_s = max(60.0, (total - self.warmup_s - self.qa_s) / max(1, self.n_questions))

    @property
    def question_index(self) -> int | None:
        return int(self.phase[1:]) if self.phase.startswith("Q") and self.phase != "QA" else None

    def mark(self, tag: str, now: float) -> None:
        if tag == self.phase or tag.startswith("R"):
            return
        if tag.startswith("Q") and tag != "QA" and not 1 <= int(tag[1:]) <= self.n_questions:
            return
        self.phase, self.phase_started, self.replies_in_phase = tag, now, 0

    def replied(self) -> None:
        self.replies_in_phase += 1

    def _next_step(self) -> str:
        i = self.question_index
        nxt = 1 if self.phase == "warmup" else (i or 0) + 1
        if nxt <= self.n_questions:
            return (f"start your reply with <Q{nxt}> and ask Q{nxt}. In this reply ask nothing else about the "
                    "previous question")
        return ("start your reply with <QA> and ask whether they have questions for you. In this reply ask "
                "nothing else")

    def note(self, now: float) -> str:
        elapsed = now - self.started_at
        remaining = self.minutes * 60 - elapsed
        in_phase = now - self.phase_started
        head = f"Private interviewer note, never read aloud. Elapsed {_mmss(elapsed)} of {_mmss(self.minutes * 60)}."

        if self.phase == "QA":
            if self.replies_in_phase >= QA_REPLIES or remaining < 20:
                return (f"{head} Time to close. Answer briefly if they asked something, then thank them, say they'll "
                        "get feedback shortly, say goodbye, and write <END>.")
            return (f"{head} Candidate questions. Answer briefly and honestly. If they have no questions, thank "
                    "them, say they'll get feedback shortly, say goodbye, and write <END>.")

        if remaining < self.qa_s * 0.75:
            return (f"{head} Time is up for questions. Don't ask anything more about the current question. "
                    "Acknowledge in a few words, then start your reply with <QA> and ask whether they have questions "
                    "for you.")

        if self.phase == "warmup":
            if self.replies_in_phase + 1 >= WARMUP_REPLIES or in_phase > self.warmup_s:
                return f"{head} Warm-up is done. Acknowledge in a few words, then {self._next_step()}."
            return f"{head} Warm-up. Respond briefly to their introduction. You may ask one short question about it, or {self._next_step()}."

        budget = self.question_s
        label = f"{self.phase}: {_mmss(in_phase)} on it of about {_mmss(budget)}, {self.replies_in_phase} follow-ups so far."
        if in_phase > budget * 1.15:
            return f"{head} {label} Over time. Wrap up with a short transition and {self._next_step()}."
        if in_phase > budget * 0.75:
            return f"{head} {label} Nearly out of time for this question: at most one more follow-up, on whatever matters most, then move on to the next question."
        if self.replies_in_phase == 1 and self.round_type in FIRST_FOLLOW_UP:
            return f"{head} {label} {FIRST_FOLLOW_UP[self.round_type]}"
        return (f"{head} {label} Stay on {self.phase}: ask one follow-up on whatever is weakest or missing in their "
                "answer. Don't move to the next question yet.")
