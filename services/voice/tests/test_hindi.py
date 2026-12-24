import pytest

from app import hindi, main, stress
from app.evaluation import EvaluateRequest, build_messages, delivery, split_answers
from app.personas import PERSONAS, persona_for
from app.prompts import closing_line, greeting, interviewer_system
from app.question_bank import ROUNDS, InterviewPlan, build_plan
from app.sentences import SentenceBuffer, normalize_for_speech
from app.session import InterviewSession, _says_goodbye
from app.stt import DeepgramStream, SttEvent
from app.timing import estimate_word_timings
from app.tts import hindi_phonemes
from app.workspace import needs_reply

from .fakes import FakeLlm, FakeStt, FakeTts
from .test_session import Clock, JudgeLlm, settle


def hindi_session(reply="ठीक है।", company="google", rnd="behavioral", judge=None, **kwargs):
    sent, clock, llm, tts = [], Clock(), FakeLlm(reply), FakeTts()

    async def send(msg):
        sent.append(msg)

    s = InterviewSession(send, FakeStt(), llm, tts, clock=clock, plan=build_plan(company, rnd, seed=1), judge=judge, language="hi", **kwargs)
    return s, sent, llm, tts, clock


def spoken(sent):
    return [m["text"] for m in sent if m["type"] == "speech"]


@pytest.mark.asyncio
async def test_greets_in_hindi_with_a_hindi_voice_and_knows_its_own_echo():
    s, sent, llm, tts, _ = hindi_session()
    await s.start()
    await settle(s)
    assert sent[0]["language"] == "hi" and "माया" in spoken(sent)[0]
    assert tts.voices == ["hf_alpha"]
    # Her own words come back through the speakers, spelled a little differently.
    await s.on_stt_event(SttEvent("final", text="मैं माया हूं और आज आपका", speech_final=True))
    assert not llm.calls and "user_start" not in [m["type"] for m in sent]
    s.on_playback_done()
    await s.on_stt_event(SttEvent("final", text="मैंने college में एक booking app बनाया।", speech_final=True))
    await settle(s)
    assert spoken(sent)[1:] == ["ठीक है।"]


def test_every_interviewer_can_greet_and_close_in_hindi():
    for company in PERSONAS:
        p = persona_for(company)
        assert hindi.VOICES[p.name].startswith("hf_")
        for rnd in ROUNDS:
            for stressful in (False, True):
                assert hindi.NAMES[p.name] in greeting(p, build_plan("general", rnd, seed=1), stressful, "hi")
        resume = InterviewPlan(company, "resume", 3)
        job = InterviewPlan(company, "resume", 3, job="Backend engineer")
        assert "job description" in greeting(p, job, language="hi") and "job description" not in greeting(p, resume, language="hi")
    assert all(_says_goodbye(closing_line(stressful, "hi")) for stressful in (False, True))
    assert not _says_goodbye("ठीक है, अगला सवाल।")


def test_only_hindi_interviews_are_told_to_speak_hindi():
    plan, p = build_plan("google", "technical", seed=1), persona_for("google")
    assert hindi.STYLE in interviewer_system(p, plan, 10, language="hi")
    assert "Hindi" not in interviewer_system(p, plan, 10)
    assert hindi.STRESS_DEBRIEF in interviewer_system(p, plan, 10, True, "hi")
    assert stress.DEBRIEF not in interviewer_system(p, plan, 10, True, "hi")


def test_hindi_replies_are_cut_into_sentences():
    b = SentenceBuffer(first_clause_chars=0)
    assert b.push("<Q1> चलिए शुरू करते हैं। आपने hash map क्यों चुना?अब") == ["<Q1> चलिए शुरू करते हैं।", "आपने hash map क्यों चुना?"]
    assert b.push(" version 3.5 की बात") == []
    assert normalize_for_speech("1→4, n ≤ 10", "hi") == "1 से 4, n ज़्यादा से ज़्यादा 10"


def test_language_marks_are_never_spoken():
    def phonemize(text, lang):
        assert (text, lang) == ("आपका system चला.", "hi")
        return "ˈaːpkaː (en)sˈɪstəm(hi) tʃəlˈaː."

    assert hindi_phonemes(phonemize, "आपका system चला।") == "ˈaːpkaː sˈɪstəm tʃəlˈaː."


def test_words_get_time_by_how_they_sound():
    t = estimate_word_timings("क्या database है।", 1000, [4, 10, 2])
    assert t.wdurations == [200, 500, 100]  # and a pause for the danda
    guessed = estimate_word_timings("है शुरुआत", 1000)
    assert guessed.wdurations[1] > 2 * guessed.wdurations[0]


@pytest.mark.asyncio
@pytest.mark.parametrize("stressful", [False, True])
async def test_cuts_in_in_hindi(stressful):
    s, sent, _, _, clock = hindi_session(judge=JudgeLlm('{"interrupt": false}'), stressful=stressful)
    s.pacer.mark("Q1", clock())
    await s.on_stt_event(SttEvent("final", text="तो शुरुआत में हमारा system"))
    clock.t += 200
    await s.on_stt_event(SttEvent("final", text="काफ़ी पुराना था"))
    await settle(s)
    assert spoken(sent) == [hindi.STRESS_CUT_INS[0] if stressful else hindi.LONG_ANSWER["behavioral"]]


@pytest.mark.asyncio
async def test_the_judge_is_asked_for_hindi():
    judge = JudgeLlm('{"interrupt": false}')
    s, _, _, _, clock = hindi_session(judge=judge)
    s.pacer.mark("Q1", clock())
    await s.on_stt_event(SttEvent("final", text="शब्द " * 40))
    await s.check_task
    assert hindi.JUDGE_NOTE in judge.calls[0][0]["content"]


@pytest.mark.asyncio
async def test_unprompted_lines_and_hints_in_a_coding_round():
    s, sent, llm, _, clock = hindi_session("सोचिए, क्या दोबारा गिनना ज़रूरी है?", rnd="coding", minutes=25)
    s.pacer.mark("Q1", clock())
    await s._show_question()
    s.on_code("python", "x = 1\n" * 80)
    await s.on_tick()
    await settle(s)
    s.on_playback_done()
    await s.on_hint()  # prepared hints are in English, so the model says them in Hindi
    await settle(s)
    s.on_playback_done()
    assert s.coding.hints[0] in llm.calls[0][-2]["content"]
    clock.t += s.pacer.question_s * 0.9
    await s.on_tick()
    await settle(s)
    assert len(spoken(sent)) == 3 and spoken(sent)[0].startswith("आगे बढ़ने") and "मिनट" in spoken(sent)[2]


@pytest.mark.asyncio
async def test_an_abrupt_ending_gets_a_hindi_goodbye():
    s, sent, *_ = hindi_session("बस इतना ही। <END>")
    await s.on_stt_event(SttEvent("final", text="मेरा कोई सवाल नहीं है।", speech_final=True))
    await settle(s)
    assert "नमस्ते" in spoken(sent)[-1] and sent[-1]["type"] == "end"


@pytest.mark.parametrize("text", ["मुझे एक हिंट चाहिए", "मैं यहाँ अटक गई", "क्या मैं array sort कर लूँ", "samajh nahi aaya", "माया सुनिए"])
def test_spots_a_question_for_the_interviewer(text):
    assert needs_reply(text, "Maya")


def test_thinking_aloud_in_hindi_is_not_a_question():
    assert not needs_reply("अब यहाँ loop चलाते हैं और sum जोड़ते हैं", "Maya")


def test_speech_recognition_follows_both_languages(monkeypatch):
    assert main.make_stt("hi").params["language"] == "multi"
    assert main.make_stt().params["language"] == "en"
    assert DeepgramStream("k", "nova-3", 1, 1).params["language"] == "en"


def test_scoring_a_hindi_interview():
    turns = [
        {"seq": 1, "speaker": "ai", "text": "अपने project के बारे में बताइए।", "start_ms": 0, "end_ms": 10},
        {"seq": 2, "speaker": "user", "text": "उम्म मतलब मैंने, actually, एक मतलबी app बनाया, उमस में", "start_ms": 20, "end_ms": 9000},
    ]
    d = delivery(EvaluateRequest(round="behavioral", turns=turns).turns)
    assert d["filler_words"] == {"उम्म": 1, "मतलब": 1, "actually": 1}
    for language in ("en", "hi"):
        req = EvaluateRequest(round="behavioral", turns=turns, language=language)
        answers = split_answers(req.turns)
        system = build_messages(req, answers, range(0, len(answers)), True, d)[0]["content"]
        assert ("This interview was in Hindi" in system) is (language == "hi")
