import pytest

from app import stress
from app.evaluation import EvaluateRequest, build_messages, delivery, split_answers
from app.prompts import interviewer_system
from app.question_bank import ROUNDS, build_plan
from app.session import InterviewSession
from app.stt import SttEvent

from .fakes import FakeLlm, FakeStt, FakeTts
from .test_session import Clock, JudgeLlm, settle


def stress_session(reply="Prove it.", judge=None, stressful=True):
    sent, clock = [], Clock()

    async def send(msg):
        sent.append(msg)

    llm = FakeLlm(reply)
    s = InterviewSession(send, FakeStt(), llm, FakeTts(), clock=clock, plan=build_plan("google", "behavioral", seed=1),
                         judge=judge or JudgeLlm('{"interrupt": false}'), stressful=stressful)
    s.pacer.mark("Q1", clock())
    return s, sent, llm, clock


async def say(s, text, done=True):
    await s.on_stt_event(SttEvent("final", text=text, speech_final=done))


@pytest.mark.parametrize("rnd", ROUNDS)
def test_only_stress_interviews_are_told_to_push(rnd):
    s, _, _, _ = stress_session()
    plan = build_plan("general", rnd, seed=1)
    assert stress.STYLE in interviewer_system(s.persona, plan, 10, True)
    assert "stress interview" not in interviewer_system(s.persona, plan, 10)


@pytest.mark.asyncio
async def test_each_reply_presses_on_something_different():
    s, _, llm, _ = stress_session()
    for text in ("I led the migration.", "It was faster.", "Everyone agreed."):
        s.on_playback_done()
        await say(s, text)
        await settle(s)
    pressed = [next(line for line in c[-1]["content"].splitlines() if line.startswith("Pressure")) for c in llm.calls]
    assert len(set(pressed)) == 3


@pytest.mark.asyncio
async def test_cuts_a_long_answer_short_where_a_normal_interviewer_would_wait():
    for stressful in (True, False):
        s, sent, _, clock = stress_session(stressful=stressful)
        await say(s, "So it all began with the old billing system", done=False)
        clock.t += 60
        await say(s, "and then there was another meeting about it", done=False)
        await settle(s)
        cut = [m for m in sent if m["type"] == "turn_end" and m.get("cut_in")]
        assert bool(cut) is stressful


@pytest.mark.asyncio
async def test_cut_ins_vary_and_stop_at_the_limit():
    s, sent, _, clock = stress_session()
    for _ in range(6):
        clock.t += 30
        s.on_playback_done()
        await say(s, "Well the thing about it is", done=False)
        clock.t += 60
        await say(s, "that it was all quite complicated", done=False)
        await settle(s)
        s.state.user_text.clear()
        s.state.user_turn_open = False
    said = [m["text"] for m in sent if m["type"] == "speech"]
    assert len(said) == stress.STRESS_LIMITS.per_question == len(set(said))


@pytest.mark.asyncio
async def test_the_judge_is_told_to_be_quicker_to_cut_in():
    for stressful in (True, False):
        judge = JudgeLlm('{"interrupt": false}')
        s, *_ = stress_session(judge=judge, stressful=stressful)
        await say(s, "word " * 40, done=False)
        await s.check_task
        assert (stress.JUDGE_NOTE in judge.calls[0][0]["content"]) is stressful


@pytest.mark.asyncio
async def test_an_abrupt_ending_still_drops_the_act():
    s, sent, *_ = stress_session(reply="We're done. <END>")
    await say(s, "No questions from me.")
    await settle(s)
    assert stress.DEBRIEF in [m["text"] for m in sent if m["type"] == "speech"][-1]
    assert sent[-1]["type"] == "end"


def test_scoring_knows_the_doubt_was_deliberate():
    base = {
        "round": "behavioral",
        "turns": [
            {"seq": 1, "speaker": "ai", "text": "Tell me about a conflict.", "start_ms": 0, "end_ms": 10},
            {"seq": 2, "speaker": "user", "text": "I disagreed with my lead about the release date.", "start_ms": 20, "end_ms": 9000},
        ],
    }
    for persona in ("normal", "stress"):
        req = EvaluateRequest(**base, persona=persona)
        answers = split_answers(req.turns)
        system = build_messages(req, answers, range(0, len(answers)), True, delivery(req.turns))[0]["content"]
        assert ("This was a stress interview" in system) is (persona == "stress")
