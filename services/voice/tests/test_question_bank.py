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


def test_new_rounds_have_questions_and_technical_notes():
    for rnd in ("technical", "hr", "managerial"):
        plan = build_plan("amazon", rnd, 3, seed=2)
        assert len(plan.questions) == QUESTIONS_PER_ROUND[rnd]
    assert all(q.notes.get("key_points") for q in load_bank() if q.round_type == "technical")


def test_adapts_the_next_question_to_how_the_candidate_did():
    from app.question_bank import adapt_next

    plan = build_plan("general", "technical", 3, seed=4)
    first = plan.questions[0].difficulty
    harder = adapt_next(plan, 1, 5)
    if harder:
        assert harder.difficulty > first or harder.difficulty == 5
    plan2 = build_plan("general", "technical", 3, seed=4)
    easier = adapt_next(plan2, 1, 1)
    assert easier is None or easier.difficulty < plan2.questions[0].difficulty + 1
    assert adapt_next(plan2, 1, 3) is None  # an average answer changes nothing
    plan2.adaptive = False
    assert adapt_next(plan2, 1, 5) is None


def test_a_plan_can_include_a_topic_to_practise():
    for seed in range(20):
        assert build_plan("google", "coding", 3, seed=seed, topic="graphs").questions[0].topic == "graphs"
        plan = build_plan("google", "technical", 3, seed=seed, topic="os")
        assert [q.topic for q in plan.questions].count("os") == 1
        assert len(plan.questions) == QUESTIONS_PER_ROUND["technical"]
    # A topic from another round is ignored; one that only another company asks about is still used.
    assert build_plan("google", "coding", topic="os", seed=1).topic is None
    assert "customer_obsession" in {q.topic for q in build_plan("google", "behavioral", topic="customer_obsession").questions}


def test_the_practised_topic_is_never_swapped_out():
    from app.question_bank import adapt_next

    for seed in range(20):
        plan = build_plan("general", "technical", 3, seed=seed, topic="networks")
        for asked, rating in ((1, 5), (2, 1), (3, 5)):
            adapt_next(plan, asked, rating)
        assert "networks" in {q.topic for q in plan.questions}


def test_a_quick_interview_has_two_questions_and_nothing_to_build():
    assert len(build_plan("amazon", "behavioral", 2, seed=1, quick=True).questions) == 2
    with pytest.raises(ValueError):
        build_plan("google", "coding", quick=True)
