import asyncio

import pytest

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
    # The candidate's words reach the model wrapped as data, after the greeting.
    assert llm.calls[0][-1] == {"role": "user", "content": "<candidate>I'm a final year student.</candidate>"}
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
async def test_time_up_note_is_added_near_the_end():
    clock = Clock()
    sent = []

    async def send(msg):
        sent.append(msg)

    s = InterviewSession(send, FakeStt(), FakeLlm("Ok."), FakeTts(), clock=clock, minutes=10)
    clock.t += 9.5 * 60
    await s.on_stt_event(SttEvent("final", text="Long answer.", speech_final=True))
    await settle(s)
    assert any(m["role"] == "system" and "Time check" in m["content"] for m in s.state.history[1:])


@pytest.mark.asyncio
async def test_never_speaks_lines_the_model_writes_for_the_candidate():
    s, sent, *_ = make(reply="What happened next? <candidate>We shipped it.</candidate> Great, and then?")
    await s.on_stt_event(SttEvent("final", text="My answer.", speech_final=True))
    await settle(s)
    assert [m["text"] for m in sent if m["type"] == "speech"] == ["What happened next?"]
    assert [m for m in sent if m["type"] == "metrics"][-1]["truncated"] is True
