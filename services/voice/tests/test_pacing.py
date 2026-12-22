from app.pacing import Pacer, strip_tags


def test_strip_tags_handles_spacing_and_brackets():
    assert strip_tags("<Q2> So, next one.") == ("So, next one.", ["Q2"])
    assert strip_tags("[QA] Any questions for me?") == ("Any questions for me?", ["QA"])
    assert strip_tags("No tags here.") == ("No tags here.", [])


def test_warmup_moves_to_first_question_after_one_exchange():
    p = Pacer(n_questions=3, minutes=10, started_at=0)
    assert "may ask one short question" in p.note(20)
    p.replied()
    assert "Warm-up is done" in p.note(40) and "<Q1>" in p.note(40)


def test_question_over_budget_moves_on_and_last_question_goes_to_candidate_questions():
    p = Pacer(n_questions=2, minutes=10, started_at=0)
    p.mark("Q1", 60)
    assert "Stay on Q1" in p.note(90)
    assert "Over time" in p.note(60 + p.question_s * 1.2) and "<Q2>" in p.note(60 + p.question_s * 1.2)
    p.mark("Q2", 300)
    assert "<QA>" in p.note(300 + p.question_s * 1.2)


def test_out_of_range_tags_are_ignored_and_candidate_questions_end_the_interview():
    p = Pacer(n_questions=1, minutes=10, started_at=0)
    p.mark("Q5", 10)
    assert p.phase == "warmup"
    p.mark("QA", 500)
    assert "Candidate questions" in p.note(510)
    p.replied(); p.replied()
    assert "<END>" in p.note(540)


def test_system_design_first_follow_up_checks_requirements():
    p = Pacer(n_questions=1, minutes=10, started_at=0, round_type="system_design")
    p.mark("Q1", 60)
    p.replied()  # presented the problem
    assert "requirements and scale" in p.note(100)
    p.replied()
    assert "requirements and scale" not in p.note(140)
