import json
from collections import Counter

import pytest

from app.question_bank import BANK_PATH, COMPANIES, QUESTIONS_PER_ROUND, ROUNDS, build_plan, load_bank


def test_bank_is_well_formed():
    bank = load_bank()
    assert len(bank) >= 150
    assert len({q.id for q in bank}) == len(bank)
    for q in bank:
        assert q.round_type in ROUNDS and 1 <= q.difficulty <= 5 and q.prompt.strip()
        assert set(q.companies) <= set(COMPANIES)
    # Every company has enough material for every round.
    for company in COMPANIES:
        for rnd in ROUNDS:
            topics = {q.topic for q in bank if q.round_type == rnd and company in q.companies}
            assert len(topics) >= QUESTIONS_PER_ROUND[rnd], (company, rnd)
    assert json.loads(BANK_PATH.read_text())["version"] == 1


@pytest.mark.parametrize("company", COMPANIES)
@pytest.mark.parametrize("rnd", ROUNDS)
def test_plan_has_distinct_topics_ordered_easy_first(company, rnd):
    plan = build_plan(company, rnd, 3, seed=7)
    assert len(plan.questions) == QUESTIONS_PER_ROUND[rnd]
    assert len({q.topic for q in plan.questions}) == len(plan.questions)
    assert [q.difficulty for q in plan.questions] == sorted(q.difficulty for q in plan.questions)


def test_amazon_behavioral_uses_leadership_principles_only():
    for seed in range(20):
        assert all(q.companies == ("amazon",) for q in build_plan("amazon", "behavioral", seed=seed).questions)


def test_difficulty_steers_selection():
    easy = Counter(q.difficulty for s in range(30) for q in build_plan("general", "coding", 1, seed=s).questions)
    hard = Counter(q.difficulty for s in range(30) for q in build_plan("general", "coding", 5, seed=s).questions)
    assert sum(d * n for d, n in easy.items()) < sum(d * n for d, n in hard.items())


def test_rejects_unknown_modes():
    with pytest.raises(ValueError):
        build_plan("netflix", "behavioral")
    with pytest.raises(ValueError):
        build_plan("google", "trivia")


def test_coding_and_system_design_questions_have_interviewer_notes():
    for q in load_bank():
        if q.round_type == "coding":
            assert {"example", "clarify", "hints", "solution"} <= q.notes.keys(), q.id
            assert len(q.notes["hints"]) >= 2, q.id
        elif q.round_type == "system_design":
            assert {"scale", "core", "deep_dives", "signals"} <= q.notes.keys(), q.id
