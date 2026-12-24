import asyncio

import pytest

from app.question_bank import build_plan
from app.session import InterviewSession
from app.stt import SttEvent

from .fakes import FakeLlm, FakeStt, FakeTts


class Clock:
    def __init__(self):
        self.t = 100.0

    def __call__(self):
        return self.t


async def settle(session):
    if session.reply_task:
        try:
            await session.reply_task
        except asyncio.CancelledError:
            pass


def make(reply="Thanks, that's helpful. Tell me about a project you're proud of.", delay=0.0):
    sent = []

    async def send(msg):
        sent.append(msg)

    stt, llm = FakeStt(), FakeLlm(reply, delay)
    s = InterviewSession(send, stt, llm, FakeTts(), clock=Clock())
    return s, sent, stt, llm


def types(sent):
    return [m["type"] for m in sent]


@pytest.mark.asyncio
async def test_greets_then_replies_sentence_by_sentence_after_end_of_turn():
    s, sent, stt, llm = make()
    await s.start()
    await settle(s)
    assert types(sent) == ["ready", "speech", "reply_done"] and sent[1]["text"].startswith("Hi, I'm Maya")
    s.on_playback_done()  # the browser finished playing the greeting

    await s.on_audio(b"\0\0" * 160)
    await s.on_stt_event(SttEvent("interim", text="I'm a final year"))
    await s.on_stt_event(SttEvent("final", text="I'm a final year student.", speech_final=True, last_word_end_s=1.0))
    await settle(s)

    t = types(sent)
    assert t[3:] == ["user_start", "transcript", "transcript", "turn_end", "speech", "speech", "metrics", "reply_done"]
    assert [m["text"] for m in sent if m["type"] == "speech"][1:] == [
        "Thanks, that's helpful.", "Tell me about a project you're proud of."]
    metrics = sent[-2]
    assert metrics["turn"] == 1 and metrics["sentences"] == 2 and metrics["interrupted"] is False
    assert metrics["tts_first_audio_ms"] is not None
    # The candidate's words reach the model wrapped as data, followed by a private pacing note.
    assert llm.calls[0][-2] == {"role": "user", "content": "<candidate>I'm a final year student.</candidate>"}
    assert llm.calls[0][-1]["role"] == "system" and "Warm-up" in llm.calls[0][-1]["content"]
    assert s.state.history[-1] == {"role": "assistant", "content": "Thanks, that's helpful. Tell me about a project you're proud of."}


@pytest.mark.asyncio
async def test_waits_for_utterance_end_when_endpointing_does_not_fire():
    s, sent, *_ = make()
    await s.on_stt_event(SttEvent("final", text="So I led the backend.", speech_final=False))
    assert "turn_end" not in types(sent)
    await s.on_stt_event(SttEvent("utterance_end"))
    await settle(s)
    assert "turn_end" in types(sent)


@pytest.mark.asyncio
async def test_silence_does_not_trigger_a_reply():
    s, sent, *_ = make()
    await s.on_stt_event(SttEvent("utterance_end"))
    assert "turn_end" not in types(sent)


@pytest.mark.asyncio
async def test_barge_in_cancels_the_reply_and_tells_the_browser():
    s, sent, _, _ = make(reply="One two three four five six seven eight. Nine ten eleven twelve.", delay=0.02)
    await s.on_stt_event(SttEvent("final", text="My answer.", speech_final=True))
    await asyncio.sleep(0.05)
    await s.on_stt_event(SttEvent("interim", text="sorry one more"))
    await settle(s)
    assert "interrupt" in types(sent)
    metrics = [m for m in sent if m["type"] == "metrics"][-1]
    assert metrics["interrupted"] is True


@pytest.mark.asyncio
async def test_one_word_noise_is_not_a_barge_in():
    s, sent, *_ = make()
    await s.start()
    await s.on_stt_event(SttEvent("interim", text="mm"))
    await settle(s)
    assert "interrupt" not in types(sent)


@pytest.mark.asyncio
async def test_end_marker_ends_the_interview_without_being_spoken():
    s, sent, *_ = make(reply="Thanks for your time today, take care! <END>")
    await s.on_stt_event(SttEvent("final", text="No questions.", speech_final=True))
    await settle(s)
    spoken = [m["text"] for m in sent if m["type"] == "speech"]
    assert spoken == ["Thanks for your time today, take care!"]
    assert sent[-1]["type"] == "end" and s.state.ended


@pytest.mark.asyncio
async def test_talking_over_the_greeting_interrupts_it():
    s, sent, *_ = make()
    await s.start()
    await settle(s)
    await s.on_stt_event(SttEvent("interim", text="hi sorry I"))
    assert "interrupt" in types(sent)


@pytest.mark.asyncio
async def test_caps_reply_length_and_drops_model_notes():
    s, sent, *_ = make(reply="One is here. Two is here. (Note: waiting for input.) Three is here. Four is here.")
    await s.on_stt_event(SttEvent("final", text="My answer.", speech_final=True))
    await settle(s)
    assert [m["text"] for m in sent if m["type"] == "speech"] == ["One is here.", "Two is here.", "Three is here."]


@pytest.mark.asyncio
async def test_consecutive_answers_are_merged_into_one_user_message():
    s, sent, _, llm = make(reply="Hmm, one moment please. Then more.", delay=0.02)
    await s.on_stt_event(SttEvent("final", text="First part.", speech_final=True))
    await asyncio.sleep(0.01)
    await s.on_stt_event(SttEvent("final", text="and second part.", speech_final=True))
    await settle(s)
    users = [m for m in s.state.history if m["role"] == "user"]
    assert users == [{"role": "user", "content": "<candidate>First part. and second part.</candidate>"}]


@pytest.mark.asyncio
async def test_company_mode_sets_persona_voice_and_plan():
    from app.question_bank import build_plan

    sent = []

    async def send(msg):
        sent.append(msg)

    tts = FakeTts()
    s = InterviewSession(send, FakeStt(), FakeLlm("Ok then."), tts, clock=Clock(), plan=build_plan("amazon", "behavioral", seed=1))
    await s.start()
    await settle(s)
    assert sent[0]["interviewer"] == "Nicole" and len(sent[0]["questions"]) == 3
    assert tts.voices == ["af_nicole"]
    assert "Leadership Principle" in s.state.history[0]["content"]


@pytest.mark.asyncio
async def test_pacing_note_asks_to_wrap_up_near_the_end():
    clock = Clock()
    s = InterviewSession(_noop, FakeStt(), FakeLlm("Ok."), FakeTts(), clock=clock, minutes=10)
    clock.t += 9.5 * 60
    await s.on_stt_event(SttEvent("final", text="Long answer.", speech_final=True))
    await settle(s)
    note = s.llm.calls[0][-1]
    assert note["role"] == "system" and "<QA>" in note["content"] and "Time is up" in note["content"]
    # The note is per request: it isn't kept in the conversation history.
    assert all("Private interviewer note" not in m["content"] for m in s.state.history)


@pytest.mark.asyncio
async def test_question_tags_are_not_spoken_and_move_the_interview_forward():
    clock = Clock()
    sent = []

    async def send(msg):
        sent.append(msg)

    reply = "<Q1> Okay, let's get into it. Tell me about a time you disagreed with your manager."
    s = InterviewSession(send, FakeStt(), FakeLlm(reply), FakeTts(), clock=clock)
    await s.on_stt_event(SttEvent("final", text="I'm a student.", speech_final=True))
    await settle(s)
    spoken = [m["text"] for m in sent if m["type"] == "speech"]
    assert spoken == ["Okay, let's get into it.", "Tell me about a time you disagreed with your manager."]
    assert s.pacer.phase == "Q1" and s.pacer.replies_in_phase == 1
    assert s.state.history[-1]["content"].startswith("<Q1> Okay")


async def _noop(msg):
    pass


@pytest.mark.asyncio
async def test_never_speaks_lines_the_model_writes_for_the_candidate():
    s, sent, *_ = make(reply="What happened next? <candidate>We shipped it.</candidate> Great, and then?")
    await s.on_stt_event(SttEvent("final", text="My answer.", speech_final=True))
    await settle(s)
    assert [m["text"] for m in sent if m["type"] == "speech"] == ["What happened next?"]
    assert [m for m in sent if m["type"] == "metrics"][-1]["truncated"] is True


@pytest.mark.asyncio
async def test_adds_a_goodbye_when_the_model_ends_abruptly():
    s, sent, *_ = make(reply="We use Kafka and Flink for that. <END>")
    await s.on_stt_event(SttEvent("final", text="What's your stack?", speech_final=True))
    await settle(s)
    spoken = [m["text"] for m in sent if m["type"] == "speech"]
    assert spoken == ["We use Kafka and Flink for that.", "Thanks so much for your time today. You'll get your feedback shortly. Take care!"]
    assert sent[-1]["type"] == "end"


@pytest.mark.asyncio
async def test_ignores_the_interviewers_own_voice_echoing_back():
    s, sent, *_ = make(reply="Tell me about a project you're proud of.", delay=0.0)
    await s.on_stt_event(SttEvent("final", text="I'm a student.", speech_final=True))
    await settle(s)
    sent.clear()
    # Playback is still going: the mic picks up the speakers.
    await s.on_stt_event(SttEvent("interim", text="a project you're proud"))
    await s.on_stt_event(SttEvent("final", text="tell me about a project you're proud of", speech_final=True))
    assert "interrupt" not in types(sent) and "turn_end" not in types(sent)
    # The candidate's real answer still gets through.
    await s.on_stt_event(SttEvent("final", text="Sure, I built a budgeting app for students.", speech_final=True))
    await settle(s)
    assert "turn_end" in types(sent)


class JudgeLlm:
    def __init__(self, verdict):
        self.verdict = verdict
        self.calls = []

    async def stream(self, messages):
        self.calls.append(messages)
        yield self.verdict


def coding_session(judge, clock):
    sent = []

    async def send(msg):
        sent.append(msg)

    s = InterviewSession(send, FakeStt(), FakeLlm("Okay."), FakeTts(), clock=clock,
                         plan=build_plan("google", "coding", seed=1), judge=judge)
    s.pacer.mark("Q1", clock())
    return s, sent


LONG = "so my plan is to sort the array first and then for every element I scan all the other elements " \
       "to find a match which I think gives us linear time overall because sorting is basically free here"


@pytest.mark.asyncio
async def test_cuts_in_mid_answer_when_the_candidate_is_off_track():
    clock = Clock()
    judge = JudgeLlm('{"interrupt": true, "say": "Sorry to jump in, is sorting really free here?"}')
    s, sent = coding_session(judge, clock)
    await s.on_stt_event(SttEvent("final", text=LONG, speech_final=False))
    await s.check_task
    await settle(s)
    turn_end = next(m for m in sent if m["type"] == "turn_end")
    assert turn_end["cut_in"] is True and turn_end["text"] == LONG
    speech = [m for m in sent if m["type"] == "speech"]
    assert speech[0]["text"] == "Sorry to jump in, is sorting really free here?" and speech[0]["interjection"] is True
    assert sent[-1]["type"] == "reply_done"
    assert s.state.history[-1]["content"].startswith("(cutting in)")
    # The candidate's trailing words right after the cut-in are dropped; later speech is a new turn.
    await s.on_stt_event(SttEvent("final", text="free here", speech_final=False))
    assert s.state.user_text == []
    clock.t += 2
    s.on_playback_done()
    await s.on_stt_event(SttEvent("final", text="Right, sorting is n log n.", speech_final=True))
    await settle(s)
    assert sent[-1]["type"] == "reply_done" and s.state.turn == 2


@pytest.mark.asyncio
async def test_stays_quiet_when_the_judge_says_no_and_checks_are_rate_limited():
    clock = Clock()
    judge = JudgeLlm('{"interrupt": false}')
    s, sent = coding_session(judge, clock)
    await s.on_stt_event(SttEvent("final", text=LONG, speech_final=False))
    await s.check_task
    await s.on_stt_event(SttEvent("final", text=LONG, speech_final=False))  # too soon for another check
    assert len(judge.calls) == 1 and "turn_end" not in types(sent)
    clock.t += 16
    await s.on_stt_event(SttEvent("final", text=LONG, speech_final=False))
    await s.check_task
    assert len(judge.calls) == 2 and "turn_end" not in types(sent)


@pytest.mark.asyncio
async def test_no_checks_during_warm_up():
    clock = Clock()
    judge = JudgeLlm('{"interrupt": true, "say": "Stop."}')
    sent = []

    async def send(msg):
        sent.append(msg)

    s = InterviewSession(send, FakeStt(), FakeLlm("Okay."), FakeTts(), clock=clock, judge=judge)
    await s.on_stt_event(SttEvent("final", text=LONG, speech_final=False))
    assert judge.calls == [] and s.check_task is None


@pytest.mark.asyncio
async def test_rating_tags_are_private_and_reported_at_the_end():
    clock = Clock()
    sent = []

    async def send(msg):
        sent.append(msg)

    plan = build_plan("general", "technical", 3, seed=1)
    s = InterviewSession(send, FakeStt(), FakeLlm("<R4> <Q1> Okay. What is a deadlock?"), FakeTts(), clock=clock, plan=plan)
    await s.on_stt_event(SttEvent("final", text="I'm a student.", speech_final=True))
    await settle(s)
    spoken = [m["text"] for m in sent if m["type"] == "speech"]
    assert spoken == ["Okay.", "What is a deadlock?"]
    assert sent[-3]["question_id"] == plan.questions[0].id  # the speech carries the question it's about
    s.llm = FakeLlm("<R2> Can you give an example? <END>")
    await s.on_stt_event(SttEvent("final", text="It's when threads wait.", speech_final=True))
    await settle(s)
    turn_end = [m for m in sent if m["type"] == "turn_end"][-1]
    assert turn_end["question_id"] == plan.questions[0].id
    end = sent[-1]
    assert end["type"] == "end" and end["ratings"] == [
        {"question_id": plan.questions[0].id, "rating": 2, "difficulty": plan.questions[0].difficulty}]
    # The next reply's private note carried the current question's notes.
    assert "What a good answer covers" in s.llm.calls[0][-1]["content"]


@pytest.mark.asyncio
async def test_typed_answers_are_whole_turns():
    s, sent, *_ = make()
    await s.on_text_answer("  I built a chat app with WebSockets.  ")
    await settle(s)
    t = types(sent)
    assert t[:2] == ["user_start", "turn_end"] and "speech" in t
    assert s.state.history[1]["content"] == "<candidate>I built a chat app with WebSockets.</candidate>"


@pytest.mark.asyncio
async def test_each_turn_says_how_long_the_candidate_paused():
    s, sent, stt, llm = make()
    await s.start()
    await settle(s)
    s.on_playback_done()  # at 100.0
    await s.on_audio(b"\0\0" * 160)  # the stream's clock starts here too
    s.clock.t = 110.0
    await s.on_stt_event(SttEvent("final", text="I built a", words=[(2.0, 2.2), (2.3, 2.5), (2.6, 2.8)]))
    await s.on_stt_event(SttEvent("final", text="booking app", speech_final=True, words=[(3.7, 4.1), (4.2, 4.5)]))
    await settle(s)
    assert next(m for m in sent if m["type"] == "turn_end")["speech"] == {"pauses_ms": [900], "wait_ms": 2000}

    sent.clear()
    await s.on_text_answer("A typed answer has no pauses")
    await settle(s)
    assert next(m for m in sent if m["type"] == "turn_end")["speech"] is None


@pytest.mark.asyncio
async def test_a_dropped_stream_is_not_counted_as_a_pause():
    s, sent, *_ = make()
    await s.start()
    await settle(s)
    s.on_playback_done()
    await s.on_audio(b"\0\0" * 160)
    await s.on_stt_event(SttEvent("final", text="I built", words=[(20.0, 20.2), (20.3, 20.5)]))
    await s.on_stt_event(SttEvent("reconnected"))
    await s.on_stt_event(SttEvent("final", text="an app", speech_final=True, words=[(5.0, 5.2), (5.3, 5.5)]))
    await settle(s)
    assert next(m for m in sent if m["type"] == "turn_end")["speech"]["pauses_ms"] == []
