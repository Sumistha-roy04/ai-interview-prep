"""Question bank (app/data/questions.json) and interview planning: which questions to ask, in what order."""

from __future__ import annotations

import json
import random
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

COMPANIES = ("google", "microsoft", "amazon", "startup", "general")
ROUNDS = ("behavioral", "coding", "system_design")
BANK_PATH = Path(__file__).parent / "data" / "questions.json"
# Private notes the interviewer uses for coding and system design: example, constraints to give when asked,
# graded hints, the expected solution, scale numbers and deep-dive areas. Never read out verbatim.
NOTES_PATH = Path(__file__).parent / "data" / "interviewer_notes.json"

# How many main questions per round. In a 10-minute round, one coding problem done properly (clarify,
# brute force, optimise, complexity, test) is closer to a real interview than two rushed ones.
QUESTIONS_PER_ROUND = {"behavioral": 3, "coding": 1, "system_design": 1}

# What a strong answer shows, by round. Used by the interviewer for follow-ups now and by the report in week 6.
RUBRICS = {
    "behavioral": [
        "Clear situation and stakes, briefly",
        "Their own actions, saying I rather than we",
        "A concrete result, with numbers where possible",
        "Reflection: what they learned or would change",
    ],
    "coding": [
        "Asks clarifying questions about inputs and edge cases",
        "States a brute-force idea, then improves it",
        "Correct time and space complexity",
        "Walks through an example and edge cases",
    ],
    "system_design": [
        "Clarifies functional and non-functional requirements and scale",
        "Sensible high-level design and data model",
        "Identifies bottlenecks and how to scale them",
        "Explains trade-offs and failure handling",
    ],
}


@dataclass(frozen=True)
class Question:
    id: str
    round_type: str
    topic: str
    difficulty: int
    companies: tuple[str, ...]
    prompt: str
    follow_ups: tuple[str, ...] = ()
    notes: dict = field(default_factory=dict, hash=False, compare=False)


@dataclass
class InterviewPlan:
    company: str
    round_type: str
    difficulty: int
    questions: list[Question] = field(default_factory=list)

    @property
    def rubric(self) -> list[str]:
        return RUBRICS[self.round_type]


@lru_cache
def load_bank(path: Path = BANK_PATH, notes_path: Path = NOTES_PATH) -> tuple[Question, ...]:
    data = json.loads(path.read_text())
    notes = json.loads(notes_path.read_text())["notes"] if notes_path.exists() else {}
    return tuple(
        Question(
            id=q["id"], round_type=q["round_type"], topic=q["topic"], difficulty=q["difficulty"],
            companies=tuple(q["companies"]), prompt=q["prompt"], follow_ups=tuple(q.get("follow_ups", [])),
            notes=notes.get(q["id"], {}),
        )
        for q in data["questions"]
    )


def build_plan(
    company: str, round_type: str, difficulty: int = 3, seed: int | None = None, bank: tuple[Question, ...] | None = None
) -> InterviewPlan:
    if company not in COMPANIES:
        raise ValueError(f"unknown company mode: {company}")
    if round_type not in ROUNDS:
        raise ValueError(f"unknown round: {round_type}")
    difficulty = max(1, min(5, difficulty))
    rng = random.Random(seed)
    pool = [q for q in (bank or load_bank()) if q.round_type == round_type and company in q.companies]
    if company == "amazon" and round_type == "behavioral":
        # Amazon loops are built on the Leadership Principles: use LP-specific questions only.
        pool = [q for q in pool if q.companies == ("amazon",)] or pool

    # Prefer questions near the requested difficulty, with variety: one question per topic.
    rng.shuffle(pool)
    pool.sort(key=lambda q: abs(q.difficulty - difficulty))
    chosen: list[Question] = []
    topics: set[str] = set()
    for q in pool:
        if q.topic not in topics:
            chosen.append(q)
            topics.add(q.topic)
        if len(chosen) == QUESTIONS_PER_ROUND[round_type]:
            break
    # Easier first, like a real interview warming up.
    chosen.sort(key=lambda q: q.difficulty)
    return InterviewPlan(company, round_type, difficulty, chosen)
