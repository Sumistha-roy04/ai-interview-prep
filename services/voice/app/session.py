"""One live interview: candidate audio in, interviewer speech out.

    browser mic ──PCM16──▶ Deepgram (interim + final transcripts, end of turn)
    end of turn ──▶ Groq (streamed tokens) ──▶ sentence buffer ──▶ Kokoro TTS ──▶ browser
    candidate talks over Maya ──▶ cancel the reply, tell the browser to stop playback (barge-in)

Every turn records per-stage latency and sends it to the browser as a `metrics` message.
"""

from __future__ import annotations

import asyncio
import base64
import logging
import re
import time
from collections.abc import Awaitable, Callable
from dataclasses import asdict, dataclass, field

from . import hindi, stress
from .interject import InterjectLimits, InterjectState, judge_prompt, long_answer_line, parse_verdict
from .coding import LANGUAGES, for_browser, problem_for
from .live_coding import FINAL_HINT, HINT_LEADS, MAX_RUNS, MIN_RUN_GAP_S, LiveCoding
from .llm import ChatLLM
from .personas import Persona, persona_for
from .pacing import Pacer, strip_tags
from .pauses import PauseTracker
from .prompts import candidate_message, closing_line, greeting, interviewer_system, question_block
from .question_bank import InterviewPlan, adapt_next, build_plan
from .runner import BROWSER_LANGUAGES, BROWSER_RUN_LIMIT_S, Execute, Execution, RunnerUnavailable, run_tests
from .sentences import SentenceBuffer, normalize_for_speech
from .speech_queue import speech_queue
from .stt import SttEvent, SttStream
from .tts import TtsProvider
from .untrusted import in_candidate_tags
from .whiteboard import PROBE, Board, LiveBoard, LookAt, is_picture
from .workspace import HELD_REPLY_S, HISTORY_MESSAGES, Workspace, needs_reply

log = logging.getLogger("voice.session")
Send = Callable[[dict], Awaitable[None]]
BARGE_IN_MIN_WORDS = 2
PICTURE_TIMEOUT_S = 10.0  # the browser draws the picture of the board itself
MAX_REPLY_SENTENCES = 3  # a guard against rambling or multi-draft model output
MAX_QUESTION_SENTENCES = 5  # presenting a new question (with its example) takes a little longer
_META_RE = re.compile(r"\((?:note|n\.b\.|aside)[^)]*\)?", re.IGNORECASE)
_CANDIDATE_TAG_RE = re.compile(r"</?\s*candidate\b", re.IGNORECASE)


@dataclass
class TurnMetrics:
    turn: int
    eot_ms: int | None = None  # last spoken word -> end of turn detected
    llm_first_token_ms: int | None = None  # end of turn -> first LLM token
    first_sentence_ms: int | None = None  # end of turn -> first full sentence
    tts_first_audio_ms: int | None = None  # end of turn -> first audio sent to the browser
    total_ms: int | None = None  # last spoken word -> first audio sent (what the candidate feels)
    sentences: int = 0
    interrupted: bool = False
    truncated: bool = False  # the model started writing the candidate's lines and was cut off
    interjection: bool = False  # the interviewer cut in while the candidate was still talking
    unprompted: bool = False  # the interviewer spoke up by themselves, as when time is short


@dataclass
class SessionState:
    history: list[dict] = field(default_factory=list)
    user_text: list[str] = field(default_factory=list)
    user_turn_open: bool = False
    ai_speaking: bool = False
    turn: int = 0
    last_word_wall: float | None = None
    ended: bool = False
    filler_count: int = 0
    turn_started_at: float = 0.0


_END_RE = re.compile(r"<\s*/?\s*END\s*>?", re.IGNORECASE)


def strip_end_marker(sentence: str) -> tuple[str, bool]:
    """Remove the end-of-interview marker (and anything after it). Returns (text, marker_found)."""
    m = _END_RE.search(sentence)
    if not m:
        return sentence.strip(), False
    return sentence[: m.start()].strip(), True


INTERJECT_SUPPRESS_S = 1.5  # people take a moment to stop talking when interrupted
ECHO_OVERLAP = 0.8  # share of transcript words that must match the interviewer's recent speech
ECHO_WINDOW_S = 2.5  # how long after playback ends an echo can still arrive


def _words(text: str) -> list[str]:
    return hindi.WORD_RE.findall(hindi.fold(text.lower()))


_GOODBYE_RE = re.compile(r"\b(bye|goodbye|take care|thank(s| you)|have a (good|great|nice))\b", re.IGNORECASE)


def _says_goodbye(text: str) -> bool:
    return bool(_GOODBYE_RE.search(text) or hindi.GOODBYE_RE.search(text))


def _ms(a: float, b: float) -> int:
    return round((b - a) * 1000)


class InterviewSession:
    def __init__(
        self,
        send: Send,
        stt: SttStream,
        llm: ChatLLM,
        tts: TtsProvider,
        clock: Callable[[], float] = time.perf_counter,
        plan: InterviewPlan | None = None,
        minutes: int = 10,
        judge: ChatLLM | None = None,
        runner: Execute | None = None,
        stressful: bool = False,
        look: LookAt | None = None,
        language: str = "en",
    ):
        self.plan = plan or build_plan("general", "behavioral", seed=0)
        self.persona: Persona = persona_for(self.plan.company)
        self.language = language
        self.voice = hindi.VOICES[self.persona.name] if language == "hi" else self.persona.voice
        self.minutes = minutes
        self.stressful = stressful  # the interviewer interrupts and pushes back (see stress.py)
        self.started_at = clock()
        self.pacer = Pacer(len(self.plan.questions), minutes, self.started_at, self.plan.round_type)
        self.send = send
        self.stt = stt
        self.llm = llm
        self.tts = tts
        self.clock = clock
        self.state = SessionState(
            history=[{"role": "system", "content": interviewer_system(self.persona, self.plan, minutes, stressful, language)}]
        )
        self.pauses = PauseTracker()
        self.recent_ai_words: set[str] = set()  # what the interviewer said lately, to spot speaker echo
        self.recent_ai_at = 0.0
        self.audio_t0: float | None = None  # wall time of the first audio frame, to map Deepgram timestamps
        self.reply_task: asyncio.Task | None = None
        self.seq = 0
        self.plays_until = 0.0  # on time.perf_counter(): when the speech sent so far will have been heard
        # Mid-answer interjections: a fast model watches the answer while the candidate is still talking.
        self.judge = judge
        self.interject = InterjectState(stress.STRESS_LIMITS if stressful else InterjectLimits())
        self.check_task: asyncio.Task | None = None
        self.suppress_until = 0.0  # right after cutting in, the candidate's trailing words are dropped
        self.ratings: dict[int, int] = {}  # main question number -> the interviewer's latest private rating
        self.difficulties: dict[int, int] = {}
        self.runner = runner
        self.coding = LiveCoding() if self.plan.round_type == "coding" else None
        self.board = LiveBoard() if self.plan.round_type == "system_design" else None
        self.workspace: Workspace | None = self.coding or self.board
        self.look = look
        self.look_task: asyncio.Task | None = None
        self.picture: asyncio.Future[str | None] | None = None  # a picture of the board, asked of the browser
        self.picture_id = 0
        self.quiet_since = 0.0  # when either of them last finished talking
        self.run_task: asyncio.Task | None = None
        self.local_run: asyncio.Future[Execution | None] | None = None  # a run in progress in the browser
        self.local_id = 0

    # ---- inputs ---------------------------------------------------------------------------------

    async def start(self) -> None:
        await self.send(
            {
                "type": "ready",
                "live": True,
                "interviewer": self.persona.name,
                "company": self.plan.company,
                "round": self.plan.round_type,
                "questions": [q.id for q in self.plan.questions],
                "minutes": self.minutes,
                "language": self.language,
            }
        )
        self.reply_task = asyncio.create_task(self._greet())
        self.state.history.append({"role": "assistant", "content": greeting(self.persona, self.plan, self.stressful, self.language)})

    async def _greet(self) -> None:
        await self._speak_text(greeting(self.persona, self.plan, self.stressful, self.language), metrics=None)
        await self.send({"type": "reply_done", "turn": 0})

    async def on_audio(self, pcm16: bytes) -> None:
        if self.audio_t0 is None:
            self.audio_t0 = self.clock()
        await self.stt.send_audio(pcm16)

    async def on_text_answer(self, text: str) -> None:
        """A typed answer: a whole turn at once, without speech recognition."""
        text = text.strip()[:4000]
        s = self.state
        if not text or s.ended:
            return
        if self._replying():
            await self._barge_in()
        s.user_text = [text]
        s.last_word_wall = None
        if not s.user_turn_open:
            s.user_turn_open = True
            await self.send({"type": "user_start"})
        await self._end_user_turn()

    def on_playback_done(self) -> None:
        self.state.ai_speaking = False
        self.quiet_since = self.clock()
        self.pauses.asked(self.quiet_since)
        self.recent_ai_at = self.clock()  # echo can trail the end of playback a little

    async def on_stt_event(self, ev: SttEvent) -> None:
        s = self.state
        if s.ended:
            return
        if ev.kind == "reconnected":
            # A new Deepgram stream counts time from zero again.
            self.audio_t0 = None
            self.pauses.stream_restarted()
            return
        if ev.kind in ("interim", "final") and self.clock() < self.suppress_until:
            return
        if ev.kind in ("interim", "final") and ev.text and self._is_echo(ev.text):
            # The interviewer's own voice coming back through the candidate's speakers: not a reply, not a barge-in.
            log.info("ignored echo: %r", ev.text)
            return
        if ev.last_word_end_s is not None and self.audio_t0 is not None:
            s.last_word_wall = self.audio_t0 + ev.last_word_end_s

        if ev.kind in ("interim", "final") and ev.text:
            if not s.user_turn_open:
                s.user_turn_open = True
                s.turn_started_at = self.clock()
                self.interject.reset_turn()
                await self.send({"type": "user_start"})
            if s.ai_speaking or (self.reply_task and not self.reply_task.done()):
                if len(ev.text.split()) >= BARGE_IN_MIN_WORDS:
                    await self._barge_in()
            await self.send({"type": "transcript", "final": ev.kind == "final", "text": ev.text})

        if ev.kind == "final" and ev.text:
            s.user_text.append(ev.text)
            self.pauses.heard(ev, self.audio_t0)
            s.filler_count += ev.filler_count
            if not ev.speech_final:
                await self._maybe_interject()

        if (ev.kind == "final" and ev.speech_final) or ev.kind == "utterance_end":
            if s.user_text:
                await self._end_user_turn()

    def current_question_id(self) -> str | None:
        i = self.pacer.question_index
        return self.plan.questions[i - 1].id if i and i <= len(self.plan.questions) else None

    def _private_note(self) -> str:
        """Pacing, plus the current question's notes and, when it's time to move on, the next question's."""
        note = self.pacer.note(self.clock())
        current = self.pacer.question_index or 0
        parts = [note]
        rating = self.ratings.get(current)
        if current and rating is not None:
            if rating >= 4:
                parts.append("They're doing well on this one: make your next follow-up harder.")
            elif rating <= 2:
                parts.append("They're struggling: simplify your next question, or give the next hint as a question.")
        if self.stressful and current:
            parts.append(stress.tactic(self.pacer.replies_in_phase + current))
        if current:
            parts.append("Current question and your notes:\n" + question_block(current, self.plan.questions[current - 1]))
        if self.workspace and (work := self.workspace.note(self.clock())):
            parts.append(work)
        nxt = current + 1
        if nxt <= len(self.plan.questions) and f"<Q{nxt}>" in note:
            changed = adapt_next(self.plan, current, rating)
            if changed:
                log.info("adaptive: Q%d is now %s (difficulty %d)", nxt, changed.id, changed.difficulty)
            parts.append("Next question and your notes:\n" + question_block(nxt, self.plan.questions[nxt - 1]))
        return "\n\n".join(parts)

    def _is_echo(self, text: str) -> bool:
        """True when a transcript is mostly words the interviewer is saying (or just said) out loud."""
        if not self.recent_ai_words or self.clock() - self.recent_ai_at > ECHO_WINDOW_S:
            return False
        words = _words(text)
        if len(words) < 2:
            return bool(words) and self.state.ai_speaking and words[0] in self.recent_ai_words
        hits = sum(1 for w in words if w in self.recent_ai_words)
        return hits / len(words) >= ECHO_OVERLAP

    # ---- mid-answer interjections ----------------------------------------------------------------

    def _replying(self) -> bool:
        return self.state.ai_speaking or bool(self.reply_task and not self.reply_task.done())

    async def _maybe_interject(self) -> None:
        s, ij = self.state, self.interject
        if self.judge is None or not s.user_turn_open or self._replying():
            return
        now, phase = self.clock(), self.pacer.phase
        if not phase.startswith("Q") or phase == "QA":
            return
        thinking_aloud = self.workspace is not None and self.workspace.is_working(now)
        if now - s.turn_started_at > ij.limits.long_answer_s and not thinking_aloud and ij.may_interject(now, phase):
            line = (
                stress.cut_in(sum(ij.per_phase.values()), self.language)
                if self.stressful
                else long_answer_line(self.plan.round_type, self.language)
            )
            await self._interject(line, "long answer")
            return
        words = len(" ".join(s.user_text).split())
        if ij.may_check(now, words, phase):
            ij.checking, ij.last_check_at, ij.words_at_check = True, now, words
            self.check_task = asyncio.create_task(self._check(s.turn, " ".join(s.user_text)))

    async def _check(self, turn: int, partial: str) -> None:
        try:
            q = self.pacer.question_index
            question = self.plan.questions[q - 1] if q and q <= len(self.plan.questions) else None
            recent = [m for m in self.state.history if m["role"] != "system"][-6:]
            extra = "\n".join(
                note for note, on in ((stress.JUDGE_NOTE, self.stressful), (hindi.JUDGE_NOTE, self.language == "hi")) if on
            )
            messages = (
                [{"role": "system", "content": judge_prompt(self.plan.round_type, question, self.persona.name, extra)}]
                + ([{"role": "system", "content": work}] if self.workspace and (work := self.workspace.note(self.clock())) else [])
                + recent
                + [{"role": "user", "content": candidate_message(partial + " ...")}]
            )
            text = ""
            async with asyncio.timeout(5):
                async for delta in self.judge.stream(messages):
                    text += delta
            verdict = parse_verdict(text)
        except Exception as e:  # a missed interjection is harmless; never let it break the interview
            log.info("interjection check skipped: %r", e)
            return
        finally:
            self.interject.checking = False
        s = self.state
        still_talking = s.user_turn_open and s.turn == turn and not self._replying()
        if verdict.interrupt and still_talking and self.interject.may_interject(self.clock(), self.pacer.phase):
            await self._interject(verdict.say, "judge")

    async def _interject(self, say: str, why: str) -> None:
        """Cut in: close the candidate's turn where it is and speak, like any reply."""
        s = self.state
        text = " ".join(s.user_text).strip()
        s.user_text.clear()
        s.user_turn_open = False
        s.turn += 1
        now = self.clock()
        self.interject.interjected(now, self.pacer.phase)
        self.suppress_until = now + INTERJECT_SUPPRESS_S
        log.info("interjection on turn %d (%s): %s", s.turn, why, say)
        await self.send({"type": "turn_end", "turn": s.turn, "text": text, "cut_in": True, "question_id": self.current_question_id(), "speech": self.pauses.finish()})
        self._add_user_text(text)
        m = TurnMetrics(turn=s.turn, interjection=True)
        self.reply_task = asyncio.create_task(self._speak_interjection(say, now, m))

    async def _speak_interjection(self, say: str, t0: float, m: TurnMetrics, as_said: str = "(cutting in) ") -> None:
        spoken: list[str] = []
        try:
            await self._speak_sentence(say, t0, m, spoken, [])
        except asyncio.CancelledError:
            m.interrupted = True
            raise
        finally:
            if spoken:
                self.state.history.append({"role": "assistant", "content": as_said + " ".join(spoken)})
                self.pacer.replied()
            await self._send_metrics(m)
        await self.send({"type": "reply_done", "turn": m.turn})

    def _add_user_text(self, text: str) -> None:
        s = self.state
        prev = s.history[-1]
        if prev["role"] == "user":
            # The candidate kept talking after an interrupted or empty reply: keep it as one answer.
            prev["content"] = prev["content"].removesuffix("</candidate>") + " " + in_candidate_tags(text) + "</candidate>"
        else:
            s.history.append({"role": "user", "content": candidate_message(text)})

    # ---- the shared whiteboard (system design rounds) ---------------------------------------------

    async def _show_question(self) -> None:
        """Puts what the round is worked on, the editor or the board, on the candidate's screen, once per question."""
        await self._show_problem()
        qid = self.current_question_id()
        if self.board is None or qid is None or (self.board.question and self.board.question.id == qid):
            return
        question = self.plan.questions[self.pacer.question_index - 1]
        self.board.show(question)
        await self.send({"type": "board", "question_id": qid, "prompt": question.prompt})

    def on_board(self, board: Board) -> None:
        if self.board and self.board.shown:
            self.board.edit(board, self.clock())

    def on_picture(self, picture_id: object, image: object) -> None:
        """The picture of the board that _look asked for."""
        if self.picture and not self.picture.done() and picture_id == self.picture_id:
            self.picture.set_result(image if is_picture(image) else None)

    async def _look(self) -> None:
        """Looks at the drawing. If that fails, the interviewer still has the list of boxes and arrows."""
        b = self.board
        b.looking, b.looks, b.last_look_at = True, b.looks + 1, self.clock()
        seen_board, question = b.board, b.question
        try:
            self.picture_id += 1
            self.picture = asyncio.get_running_loop().create_future()
            await self.send({"type": "board_picture", "id": self.picture_id})
            async with asyncio.timeout(PICTURE_TIMEOUT_S):
                image = await self.picture
            looked = image and await self.look(image, question, seen_board)
            if looked and b.question is question:
                b.looked, b.looked_board = looked, seen_board
                log.info("looked at the board: %s | %s", looked.seen, "; ".join(looked.gaps))
                # Kept with the transcript, so the analysis knows about handwriting too. The gaps stay private.
                await self.send({"type": "board_seen", "text": looked.seen})
        except Exception as e:
            log.warning("couldn't look at the board: %r", e)
        finally:
            b.looking, self.picture = False, None

    # ---- the shared editor (coding rounds) --------------------------------------------------------

    async def _show_problem(self) -> None:
        """Puts the current question's problem and starter code on the candidate's screen, once."""
        qid = self.current_question_id()
        if self.coding is None or qid is None or (self.coding.problem and self.coding.problem.id == qid):
            return
        problem = problem_for(qid)
        if problem is None:
            return
        question = self.plan.questions[self.pacer.question_index - 1]
        self.coding.show(problem, tuple(question.notes.get("hints", ())))
        await self.send(
            {
                "type": "problem", **for_browser(problem, question.prompt),
                "hints": self.coding.hint_total,
            }
        )

    def on_code(self, language: str, code: str) -> None:
        if self.coding and self.coding.problem:
            self.coding.edit(language, code, self.clock())

    def on_run(self) -> None:
        c = self.coding
        if c is None or c.problem is None or c.running or self.state.ended:
            return
        c.running = True
        self.run_task = asyncio.create_task(self._run_code())

    async def _run_code(self) -> None:
        c = self.coding
        problem, language, code = c.problem, c.language, c.code
        try:
            now = self.clock()
            if c.runs >= MAX_RUNS or now - c.last_run_at < MIN_RUN_GAP_S:
                why = "You've used all your runs for this interview." if c.runs >= MAX_RUNS else "Wait a moment before running again."
                await self.send({"type": "run_result", "status": "unavailable", "message": why})
                return
            c.runs, c.last_run_at = c.runs + 1, now
            try:
                result = await run_tests(problem, language, code, self._execute)
            except RunnerUnavailable:
                others = "" if language in BROWSER_LANGUAGES else " Python and JavaScript still run."
                await self.send(
                    {
                        "type": "run_result", "status": "unavailable",
                        "message": f"The runner for {LANGUAGES[language]} isn't answering. Try again in a minute, or trace an example out loud.{others}",
                    }
                )
                return
            c.last_run, c.last_run_code = result, code
            log.info("ran %s: %s, %d of %d", problem.id, result.status, result.passed, result.total)
            await self.send({"type": "run_result", **result.for_browser()})
            if result.all_passed and not c.celebrated and not self._busy():
                c.celebrated = True
                self._reply_to_event(f"The candidate just ran their code and all {result.total} tests passed. React as you would in person.")
        finally:
            c.running = False

    async def _execute(self, language: str, source: str) -> Execution:
        """Python and JavaScript run in the candidate's browser; the rest, or a browser that can't, go to the sandbox."""
        if language in BROWSER_LANGUAGES:
            self.local_id += 1
            self.local_run = asyncio.get_running_loop().create_future()
            await self.send({"type": "run_local", "id": self.local_id, "language": language, "source": source})
            try:
                async with asyncio.timeout(BROWSER_RUN_LIMIT_S):
                    if ex := await self.local_run:
                        return ex
            except TimeoutError:
                log.warning("the browser didn't finish a %s run", language)
            finally:
                self.local_run = None
        if self.runner is None:
            raise RunnerUnavailable("no sandbox configured")
        return await self.runner(language, source)

    def on_run_output(self, data: dict) -> None:
        """What the test program printed in the browser."""
        run = self.local_run
        if run is None or run.done() or data.get("id") != self.local_id:
            return
        status, stdout, message = data.get("status"), data.get("stdout"), data.get("message")
        ok = status in ("finished", "timeout", "crashed") and isinstance(stdout, str)
        run.set_result(Execution(status, stdout, message if isinstance(message, str) else "") if ok else None)

    async def on_hint(self) -> None:
        """The candidate pressed the hint button. Prepared hints come first, then one made from their code."""
        c = self.coding
        if c is None or c.problem is None or self._replying() or self.state.ended or c.hints_given >= c.hint_total:
            return
        level = c.hints_given
        await self._count_hint()
        if level < len(c.hints) and self.language == "hi":
            self._reply_to_event(hindi.give_hint(c.hints[level]))
        elif level < len(c.hints):
            self._speak_up(f"{HINT_LEADS[min(level, len(HINT_LEADS) - 1)]} {c.hints[level]}")
        else:
            self._reply_to_event(FINAL_HINT)

    async def _count_hint(self) -> None:
        c = self.coding
        if c and c.problem and c.hints_given < c.hint_total:
            c.hints_given += 1
            await self.send({"type": "hint", "level": c.hints_given, "total": c.hint_total})

    def _busy(self) -> bool:
        return self._replying() or self.state.user_turn_open

    def _holds_reply(self, text: str, now: float) -> bool:
        """People think aloud while they type or draw. That goes in the transcript, but doesn't need an answer each time."""
        w = self.workspace
        if w is None or not w.shown or self.pacer.question_index is None:
            return False
        first = not w.explained
        w.explained = True
        return not first and w.is_working(now) and not needs_reply(text, self.persona.name)

    def _speak_up(self, say: str) -> None:
        """Says a set line without being spoken to."""
        now = self.clock()
        m = TurnMetrics(turn=self.state.turn, interjection=True, unprompted=True)
        self.reply_task = asyncio.create_task(self._speak_interjection(say, now, m, as_said=""))

    def _reply_to_event(self, event: str) -> None:
        self.state.history.append({"role": "system", "content": event})
        self._start_reply(self.clock(), TurnMetrics(turn=self.state.turn, interjection=True, unprompted=True))

    async def on_tick(self) -> None:
        """Called every second. In rounds with an editor or a board the candidate can be silent for minutes, so the clock has to speak."""
        w = self.workspace
        if w is None or self.state.ended:
            return
        now = self.clock()
        if self.board and self.look and self.board.wants_look(now):
            self.look_task = asyncio.create_task(self._look())  # in the background, whoever is talking
        if self._busy():
            return
        left = self.minutes * 60 - (now - self.started_at)
        if left < -60:
            await self._speak_text(closing_line(self.stressful, self.language), metrics=None)
            await self.send({"type": "reply_done", "turn": self.state.turn})
            await self._end()
            return
        if not w.shown or self.pacer.question_index is None:
            return
        in_question = now - self.pacer.phase_started
        if left < self.pacer.qa_s * 0.75:
            if not w.called_time:
                w.called_time = True
                self._reply_to_event("Time is up for this question. Stop them kindly and follow your private note.")
        elif in_question > self.pacer.question_s * 0.8 and not w.warned_time:
            w.warned_time = True
            minutes = max(1, round((self.pacer.question_s - in_question) / 60))
            unit = "minute" if minutes == 1 else "minutes"
            self._speak_up(
                hindi.time_check(minutes)
                if self.language == "hi"
                else f"Quick time check, we have about {minutes} {unit} left on this one. Where are you with it?"
            )
        elif w.wants_approach:
            w.asked_approach = True
            self._speak_up(hindi.APPROACH[self.plan.round_type] if self.language == "hi" else w.approach_line)
        elif w.held_since is not None and now - max(w.held_since, w.last_edit_at) > HELD_REPLY_S:
            self._start_reply(now, TurnMetrics(turn=self.state.turn))
        elif self.board and self.board.wants_probe(now, self.quiet_since):
            self.board.probed(now)
            self._reply_to_event(PROBE)

    # ---- turn handling --------------------------------------------------------------------------

    async def _barge_in(self) -> None:
        if self.reply_task and not self.reply_task.done():
            self.reply_task.cancel()
        if self.state.ai_speaking or self.reply_task:
            self.state.ai_speaking = False
            await self.send({"type": "interrupt"})
            log.info("barge-in on turn %d", self.state.turn)

    async def _end_user_turn(self) -> None:
        s = self.state
        text = " ".join(s.user_text).strip()
        s.user_text.clear()
        s.user_turn_open = False
        s.turn += 1
        eot = self.quiet_since = self.clock()
        metrics = TurnMetrics(turn=s.turn, eot_ms=_ms(s.last_word_wall, eot) if s.last_word_wall else None)
        hold = self._holds_reply(text, eot)
        await self.send(
            {
                "type": "turn_end", "turn": s.turn, "text": text, "question_id": self.current_question_id(),
                "speech": self.pauses.finish(), **({"hold": True} if hold else {}),
            }
        )
        self._add_user_text(text)
        if self.check_task and not self.check_task.done():
            self.check_task.cancel()  # the answer is complete; the normal reply takes over
        if self.reply_task and not self.reply_task.done():
            self.reply_task.cancel()
        if hold:
            self.workspace.held_since = eot  # answered by on_tick if they stop working and wait
            return
        self._start_reply(eot, metrics)

    def _start_reply(self, eot: float, metrics: TurnMetrics) -> None:
        if self.workspace:
            self.workspace.held_since = None
        self.reply_task = asyncio.create_task(self._reply(eot, metrics))

    async def _reply(self, eot: float, m: TurnMetrics) -> None:
        spoken: list[str] = []
        tags: list[str] = []
        buf = SentenceBuffer()
        ended = False
        # The pacing note goes with this request only; it isn't kept in the history.
        history = self.state.history
        if self.workspace and len(history) > HISTORY_MESSAGES:
            history = history[:1] + history[1 - HISTORY_MESSAGES :]
        messages = history + [{"role": "system", "content": self._private_note()}]
        try:
            async for delta in self.llm.stream(messages):
                if m.llm_first_token_ms is None:
                    m.llm_first_token_ms = _ms(eot, self.clock())
                for sentence in buf.push(delta):
                    clean, hit = strip_end_marker(sentence)
                    ended = ended or hit
                    if clean:
                        await self._speak_sentence(clean, eot, m, spoken, tags)
                    if ended:
                        break
                if ended:
                    break
            if not ended:
                for sentence in buf.flush():
                    clean, hit = strip_end_marker(sentence)
                    ended = ended or hit
                    if clean:
                        await self._speak_sentence(clean, eot, m, spoken, tags)
            if ended and not _says_goodbye(" ".join(spoken)):
                # Some replies end the interview abruptly; a real interviewer always says goodbye.
                goodbye = closing_line(self.stressful, self.language)
                await self._speak_text(goodbye, metrics=m, eot=eot)
                spoken.append(goodbye)
        except asyncio.CancelledError:
            m.interrupted = True
            raise
        except Exception:
            log.exception("reply failed")
            await self.send({"type": "error", "message": "The interviewer couldn't reply. Please try again."})
        finally:
            # Remember only what was actually said, so an interrupted reply stays truthful in the history.
            if spoken:
                prefix = "".join(f"<{t}> " for t in dict.fromkeys(tags))
                self.state.history.append({"role": "assistant", "content": prefix + " ".join(spoken)})
                self.pacer.replied()
                if self.workspace and self.pacer.phase == "warmup" and self.pacer.replies_in_phase >= 3:
                    # The warm-up is two replies. By now the problem has been asked, and the model forgot its tag.
                    self.pacer.mark("Q1", self.clock())
                    await self._show_question()
            await self._send_metrics(m)
        # Not reached when cancelled (barge-in): the browser has already stopped playback.
        await self.send({"type": "reply_done", "turn": m.turn})
        if ended:
            await self._end()

    async def _end(self) -> None:
        self.state.ended = True
        await self.send({"type": "end", "filler_count": self.state.filler_count, "ratings": self.rating_report()})

    def rating_report(self) -> list[dict]:
        """The interviewer's private 1-5 rating per main question, for the report after the interview."""
        return [
            {"question_id": self.plan.questions[i - 1].id, "rating": r, "difficulty": self.difficulties.get(i)}
            for i, r in sorted(self.ratings.items())
            if i <= len(self.plan.questions)
        ]

    async def _speak_sentence(
        self, sentence: str, eot: float, m: TurnMetrics, spoken: list[str], tags: list[str]
    ) -> None:
        sentence, found = strip_tags(sentence)
        for tag in found:
            if tag.startswith("R"):
                i = self.pacer.question_index
                if i:
                    self.ratings[i] = int(tag[1:])
                    self.difficulties[i] = self.plan.questions[i - 1].difficulty
                continue
            tags.append(tag)
            if tag == "H":
                await self._count_hint()
                continue
            self.pacer.mark(tag, self.clock())
            await self._show_question()
        cap = MAX_QUESTION_SENTENCES if any(t.startswith("Q") and t != "QA" for t in tags) else MAX_REPLY_SENTENCES
        if m.truncated or len(spoken) >= cap:
            return
        # Never speak text the model wrote in the candidate's voice (belt and braces with the API stop sequence).
        tag = _CANDIDATE_TAG_RE.search(sentence)
        if tag:
            sentence = sentence[: tag.start()]
            m.truncated = True
        sentence = _META_RE.sub("", sentence).strip()
        if not sentence:
            return
        if m.first_sentence_ms is None:
            m.first_sentence_ms = _ms(eot, self.clock())
        await self._speak_text(sentence, metrics=m, eot=eot)
        spoken.append(sentence)
        m.sentences += 1

    async def _speak_text(self, text: str, metrics: TurnMetrics | None, eot: float | None = None) -> None:
        text = normalize_for_speech(text, self.language)
        if metrics is None or not metrics.sentences:
            self.recent_ai_words = set()  # a new reply: forget the previous one
        self.recent_ai_words |= set(_words(text))
        self.recent_ai_at = self.clock() + 60  # stays valid while it plays; playback_done sets the real end
        # The first words of a reply are needed now; what follows, only when they've been played.
        first = metrics is None or not metrics.sentences
        speech = await speech_queue.speak(self.tts, text, self.voice, None if first else self.plays_until)
        now = time.perf_counter()
        self.plays_until = (now if first else max(now, self.plays_until)) + speech.seconds
        self.seq += 1
        self.state.ai_speaking = True
        await self.send(
            {
                "type": "speech",
                "question_id": self.current_question_id(),
                "seq": self.seq,
                "text": text,
                "audio_b64": base64.b64encode(speech.wav_bytes).decode("ascii"),
                "words": speech.timings.words,
                "wtimes": speech.timings.wtimes,
                "wdurations": speech.timings.wdurations,
                **({"interjection": True} if metrics and metrics.interjection and not metrics.unprompted else {}),
            }
        )
        if metrics and eot is not None and metrics.tts_first_audio_ms is None:
            now = self.clock()
            metrics.tts_first_audio_ms = _ms(eot, now)
            if metrics.eot_ms is not None:
                metrics.total_ms = metrics.eot_ms + metrics.tts_first_audio_ms

    async def _send_metrics(self, m: TurnMetrics) -> None:
        data = asdict(m)
        log.info("turn metrics %s", data)
        try:
            await self.send({"type": "metrics", **data})
        except Exception:
            pass

    async def close(self) -> None:
        for task in (self.reply_task, self.check_task, self.run_task, self.look_task):
            if task and not task.done():
                task.cancel()
        for model in (self.llm, self.judge):
            if model and (release := getattr(model, "aclose", None)):
                await release()
        await self.stt.close()
