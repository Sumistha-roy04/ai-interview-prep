from app.interject import InterjectState, parse_verdict


def test_parse_verdict_is_strict():
    assert parse_verdict('{"interrupt": false}').interrupt is False
    v = parse_verdict('Sure: {"interrupt": true, "say": "Let me stop you there. What about duplicates?"}')
    assert v.interrupt and v.say.startswith("Let me stop")
    assert parse_verdict("not json").interrupt is False
    assert parse_verdict('{"interrupt": true, "say": ""}').interrupt is False
    assert parse_verdict('{"interrupt": true, "say": "' + "word " * 60 + '"}').interrupt is False


def test_limits_per_question():
    st = InterjectState()
    assert st.may_check(100, 40, "Q1")
    assert not st.may_check(100, 10, "Q1")  # too few words
    assert not st.may_check(100, 40, "QA")
    st.interjected(100, "Q1")
    assert not st.may_interject(120, "Q1")  # too soon
    st.interjected(200, "Q1")
    assert not st.may_interject(400, "Q1")  # two per question at most
    assert st.may_interject(400, "Q2")


def test_every_round_has_interjection_guidance():
    from app.interject import WHEN, judge_prompt
    from app.question_bank import ROUNDS

    for rnd in ROUNDS:
        assert rnd in WHEN
        assert judge_prompt(rnd, None, "Maya")
    assert judge_prompt("some_new_round", None, "Maya")  # unknown rounds fall back instead of raising
