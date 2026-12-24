"""Question bank (app/data/questions.json) and interview planning: which questions to ask, in what order."""

from __future__ import annotations

import json
import random
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

COMPANIES = ("google", "microsoft", "amazon", "startup", "general")
ROUNDS = ("behavioral", "coding", "system_design", "technical", "hr", "managerial")
BANK_PATH = Path(__file__).parent / "data" / "questions.json"
# Private notes the interviewer uses for coding and system design: example, constraints to give when asked,
# graded hints, the expected solution, scale numbers and deep-dive areas. Never read out verbatim.
NOTES_PATH = Path(__file__).parent / "data" / "interviewer_notes.json"

# How many main questions per round. In a 10-minute round, one coding problem done properly (clarify,
# brute force, optimise, complexity, test) is closer to a real interview than two rushed ones.
QUESTIONS_PER_ROUND = {
    "behavioral": 3, "coding": 1, "system_design": 1,
    "technical": 4,  # CS fundamentals: shorter questions with a follow-up or two each
    "hr": 4,
    "managerial": 3,
}

# A quick interview is for talking rounds only: there's no time to build anything in one.
QUICK_ROUNDS = ("behavioral", "technical", "hr", "managerial")
QUICK_QUESTIONS = 2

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
    "technical": [
        "Technically correct, with no misconceptions",
        "Explains why, not just what: real conceptual understanding",
        "A concrete example or a real use from their own work",
        "Knows the trade-offs and limits",
    ],
    "hr": [
        "Honest, specific and consistent answers, not rehearsed cliches",
        "Shows self-awareness and motivation that fit the role",
        "Concise and confident communication",
        "Backs claims with a real example",
    ],
    "managerial": [
        "Takes ownership and acts early rather than waiting",
        "Communicates proactively with the right people",
        "Balances people, quality and delivery with clear reasoning",
        "Uses a real example and reflects on the outcome",
    ],
    "resume": [
        "Backs up the resume line with specifics only someone who did it would know",
        "Clear about their own part, saying I rather than we",
        "Explains how it worked and why it was chosen over an alternative",
        "Numbers with where they came from, and honest limits",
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
    # Adaptive plans swap questions not yet asked for easier or harder ones from `pool` as the interview goes.
    # Plans built elsewhere (such as from a resume) can turn that off and only vary follow-up depth.
    adaptive: bool = True
    pool: list[Question] = field(default_factory=list, repr=False)
    background: str = ""  # what the interviewer knows about the candidate, from their resume
    topic: str | None = None  # the one topic they asked to practise; its question is never swapped out
    job: str = ""  # the posting the candidate is preparing for, if there is one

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
    company: str, round_type: str, difficulty: int = 3, seed: int | None = None, bank: tuple[Question, ...] | None = None,
    topic: str | None = None, quick: bool = False,
) -> InterviewPlan:
    """`topic`: include a question on this one, for practising a weak spot. Ignored if the round has none.
    `quick`: a short interview with fewer questions."""
    if company not in COMPANIES:
        raise ValueError(f"unknown company mode: {company}")
    if round_type not in ROUNDS:
        raise ValueError(f"unknown round: {round_type}")
    if quick and round_type not in QUICK_ROUNDS:
        raise ValueError(f"a {round_type.replace('_', ' ')} round can't be a quick one")
    wanted_count = QUICK_QUESTIONS if quick else QUESTIONS_PER_ROUND[round_type]
    difficulty = max(1, min(5, difficulty))
    rng = random.Random(seed)
    in_round = [q for q in (bank or load_bank()) if q.round_type == round_type]
    pool = [q for q in in_round if company in q.companies]
    if company == "amazon" and round_type == "behavioral":
        # Amazon loops are built on the Leadership Principles: use LP-specific questions only.
        pool = [q for q in pool if q.companies == ("amazon",)] or pool

    # Prefer questions near the requested difficulty, with variety: one question per topic.
    rng.shuffle(pool)
    pool.sort(key=lambda q: abs(q.difficulty - difficulty))
    chosen: list[Question] = []
    # They asked for this topic, so take it from another company's questions if this one has none.
    wanted = [q for q in pool if q.topic == topic] or [q for q in in_round if topic and q.topic == topic]
    focus = min(wanted, key=lambda q: abs(q.difficulty - difficulty), default=None)
    if focus:
        chosen.append(focus)
    topics: set[str] = {q.topic for q in chosen}
    for q in pool:
        if len(chosen) == wanted_count:
            break
        if q.topic not in topics:
            chosen.append(q)
            topics.add(q.topic)
    # Easier first, like a real interview warming up.
    chosen.sort(key=lambda q: q.difficulty)
    return InterviewPlan(company, round_type, difficulty, chosen, pool=pool, topic=focus.topic if focus else None)


def adapt_next(plan: InterviewPlan, asked: int, rating: int | None) -> Question | None:
    """After `asked` main questions, re-pick the next one to suit how the candidate is doing.

    A strong answer (rating 4-5) moves the next question one step harder, a weak one (1-2) one step easier.
    Returns the new question if it changed, otherwise None. Topics already in the plan aren't repeated.
    """
    if not plan.adaptive or rating is None or asked >= len(plan.questions) or asked < 1:
        return None
    current = plan.questions[asked]
    if plan.topic and current.topic == plan.topic:
        return None
    step = 1 if rating >= 4 else -1 if rating <= 2 else 0
    target = max(1, min(5, plan.questions[asked - 1].difficulty + step))
    if step == 0 or current.difficulty == target:
        return None
    taken = {q.topic for i, q in enumerate(plan.questions) if i != asked}
    options = [q for q in plan.pool if q.topic not in taken and q.id != current.id]
    better = [q for q in options if abs(q.difficulty - target) < abs(current.difficulty - target)]
    if not better:
        return None
    pick = min(better, key=lambda q: abs(q.difficulty - target))
    plan.questions[asked] = pick
    return pick
