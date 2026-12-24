"""Mock interviews between two people: one asks, one answers.

Their audio and video go straight from browser to browser (WebRTC). This service introduces the two browsers to each
other, and does what the AI interviewer's session does for a normal interview: it writes the transcript, shows the
question, the shared editor or the whiteboard, and takes notes. Each person's microphone comes here on its own
connection, so there is never any doubt about who said what.

Rooms live in memory. The web server saves the transcript every minute (see /peer/export), and if this process restarts
it hands the room back with the turns it already has.
"""

from __future__ import annotations

import asyncio
import itertools
import json
import logging
import random
import secrets
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, WebSocket
from pydantic import BaseModel, Field, ValidationError

from . import limits
from .coding import LANGUAGES, MAX_CODE_CHARS, for_browser, is_started, problem_for
from .config import settings
from .peer_notes import Notes, take_notes
from .question_bank import COMPANIES, ROUNDS, RUBRICS, Question, load_bank
from .runner import BROWSER_LANGUAGES, BROWSER_RUN_LIMIT_S, Execute, Execution, RunnerUnavailable, run_tests
from .service_auth import require_service
from .stt import SttEvent, SttStream
from .whiteboard import Board

log = logging.getLogger("voice.peer")

Role = Literal["interviewer", "candidate"]
ROLES: tuple[Role, Role] = ("interviewer", "candidate")

TICKET_TTL_S = 60
MAX_ROOMS = 200
KEEP_EMPTY_ROOM_S = 3 * 60 * 60
MAX_MINUTES = 75
MAX_AUDIO_BYTES = 64_000
MAX_SIGNAL_CHARS = 64_000
MAX_DRAWING_CHARS = 400_000  # the web app's limit for a saved drawing

MAX_TURNS = 440  # the analysis and the database accept 500; test runs come on top
MAX_TURN_CHARS = 2_500
MERGE_GAP_MS = 15_000  # the same person carrying on after a pause is still one turn
RETAG_MS = 20_000  # "Ask" is often pressed just after the question was read out
BACKCHANNEL = {"mhm", "hmm", "mm", "uh", "huh", "yeah", "yes", "yep", "okay", "ok", "right", "sure", "cool", "nice", "great", "i", "see", "got", "it"}

GUIDE_SIZE = 12
NOTES_EVERY_S = 180.0  # on a long answer, without waiting for the next question
NOTES_RETRY_S = 60.0
MIN_NOTE_WORDS = 30
MAX_NOTES = 12
MAX_RUNS = 40
MIN_RUN_GAP_S = 2.0

Send = Callable[[dict], Awaitable[None]]
Take = Callable[[str, str, list[tuple[str, str]]], Awaitable[Notes]]


# ---- what the interviewer sees -----------------------------------------------------------------------

_NOTE_LABELS = (
    ("example", "Example"), ("clarify", "If they ask"), ("scale", "Scale"), ("hints", "Hints, one at a time"),
    ("key_points", "A strong answer covers"), ("solution", "Solution"), ("core", "Core design"),
    ("deep_dives", "Go deeper on"), ("signals", "Good signs"),
)


def guide_for(company: str, round_type: str, difficulty: int, seed: str, size: int = GUIDE_SIZE) -> list[Question]:
    """Questions to choose from: near the difficulty, one per topic first. The same room always gets the same ones."""
    pool = [q for q in load_bank() if q.round_type == round_type and company in q.companies]
    random.Random(seed).shuffle(pool)
    pool.sort(key=lambda q: abs(q.difficulty - difficulty))
    first: dict[str, Question] = {}
    for q in pool:
        first.setdefault(q.topic, q)
    picked = list(first.values())
    picked += [q for q in pool if q not in picked]
    return sorted(picked[:size], key=lambda q: q.difficulty)


def _private_view(q: Question) -> dict:
    """A question with the interviewer's notes. Never sent to the candidate."""
    notes = []
    for key, label in _NOTE_LABELS:
        if value := q.notes.get(key):
            notes.append({"label": label, "items": [str(v) for v in value] if isinstance(value, (list, tuple)) else [str(value)]})
    return {
        "id": q.id, "topic": q.topic, "difficulty": q.difficulty, "prompt": q.prompt, "follow_ups": list(q.follow_ups), "notes": notes,
    }


# ---- the room ------------------------------------------------------------------------------------------


@dataclass
class Turn:
    seq: int
    role: Role
    text: str
    start_ms: int
    end_ms: int
    question_id: str | None = None
    code: dict | None = None
    board: dict | None = None

    def view(self) -> dict:
        return {"seq": self.seq, "role": self.role, "text": self.text, "start_ms": self.start_ms, "end_ms": self.end_ms}

    def export(self) -> dict:
        return self.view() | {"question_id": self.question_id, "code": self.code, "board": self.board}

    @property
    def is_event(self) -> bool:
        """Written by the app, such as a test run, rather than said."""
        return any(w is not None and "event" in w for w in (self.code, self.board))


@dataclass
class Seat:
    role: Role
    name: str
    send: Send
    stt: SttStream | None = None
    pump: asyncio.Task | None = None
    parts: list[str] = field(default_factory=list)
    speaking_since: int | None = None  # ms into the interview
    heard_from: float = 0.0  # when speech recognition started for them


class RoomSpec(BaseModel):
    """What the web server knows about a room. It vouches for everything here."""

    room: str = Field(pattern=r"^[a-z0-9-]{8,40}$")
    round: Literal[ROUNDS]  # type: ignore[valid-type]
    company: Literal[COMPANIES] = "general"  # type: ignore[valid-type]
    difficulty: int = Field(default=3, ge=1, le=5)
    language: Literal["en", "hi"] = "en"
    saved_turns: int = Field(default=0, ge=0, le=500)
    elapsed_ms: int | None = Field(default=None, ge=0)  # since the interview started; null before that


class TicketRequest(RoomSpec):
    role: Role
    name: str = Field(min_length=1, max_length=60)


class Room:
    def __init__(
        self, spec: RoomSpec, make_stt: Callable[[str], SttStream] | None, runner: Execute | None = None,
        notes: Take | None = None, clock: Callable[[], float] = time.monotonic,
    ):
        self.id = spec.room
        self.round, self.company, self.difficulty = spec.round, spec.company, spec.difficulty
        self.spoken = spec.language
        self.clock = clock
        self.make_stt, self.runner, self.take = make_stt, runner, notes
        self.guide = guide_for(spec.company, spec.round, spec.difficulty, seed=spec.room)
        self.seats: dict[Role, Seat] = {}
        self.call = 0  # goes up whenever the two browsers have to connect to each other afresh
        # A room this process has never seen, but that has already started, was lost in a restart.
        self.started_at: float | None = None if spec.elapsed_ms is None else clock() - spec.elapsed_ms / 1000
        self.first_seq = spec.saved_turns + 1
        self.turns: list[Turn] = []
        self.ended = False
        self.question: Question | None = None
        self.asked: list[str] = []
        self.empty_since = clock()
        # The editor and the board
        self.language, self.code = "python", ""
        self.saved_code = ""
        self.board = Board()
        self.saved_board = Board()
        self.drawing: list | None = None
        self.run_result: dict | None = None
        self.runs, self.last_run_at, self.run_task = 0, -1e9, None
        self.local_id, self.local_run = 0, None
        # Notes
        self.notes: list[dict] = []
        self.noted = 0  # turns already covered
        self.noted_at = -1e9
        self.notes_retry_at = -1e9
        self.notes_task: asyncio.Task | None = None

    # ---- people ----------------------------------------------------------------------------------------

    async def join(self, role: Role, name: str, send: Send) -> Seat:
        """Takes the seat. Someone opening the room again, or after losing the connection, replaces their old seat."""
        if old := self.seats.get(role):
            await self._quietly(old.send({"type": "replaced"}))
            await self._release(old)
        seat = Seat(role, name, send)
        self.seats[role] = seat
        await send(self._welcome(role))
        if self.live:
            await self._listen(seat)
        await self._announce()
        return seat

    async def leave(self, seat: Seat) -> None:
        if self.seats.get(seat.role) is seat:
            await self._finish_utterance(seat)
            del self.seats[seat.role]
            self.empty_since = self.clock()
            await self._release(seat)
            await self._announce()
        else:
            await self._release(seat)

    async def _announce(self) -> None:
        """Tells each side who is there. A new `call` number means: drop the old connection and make a new one."""
        self.call += 1
        for role, seat in list(self.seats.items()):
            other = self.seats.get(self._other(role))
            await self._quietly(seat.send({"type": "peer", "here": other is not None, "name": other.name if other else None, "call": self.call}))

    def _welcome(self, role: Role) -> dict:
        msg = {
            "type": "room", "role": role, "round": self.round, "started": self.started_at is not None, "ended": self.ended,
            "elapsed_ms": self.now_ms(), "transcribed": self.make_stt is not None, "turns": [t.view() for t in self.turns],
            "work": self._work(), "code": {"language": self.language, "code": self.code} if self.code else None,
            "drawing": self.drawing, "run": self.run_result,
            "asked": self.question.id if self.question and role == "interviewer" else None,
            "prompt": self.question.prompt if self.question else None,
        }
        if role == "interviewer":
            msg |= {"guide": [_private_view(q) for q in self.guide], "rubric": RUBRICS[self.round], "notes": self.notes}
        return msg

    @staticmethod
    def _other(role: Role) -> Role:
        return "candidate" if role == "interviewer" else "interviewer"

    async def _release(self, seat: Seat) -> None:
        if seat.pump:
            seat.pump.cancel()
        if seat.stt:
            stt, seat.stt = seat.stt, None
            limits.interviews.add(self.clock() - seat.heard_from)
            await self._quietly(stt.close())

    @staticmethod
    async def _quietly(work: Awaitable) -> None:
        """One person's broken connection must never disturb the other."""
        try:
            await work
        except Exception as e:
            log.debug("ignored: %r", e)

    async def send_to(self, role: Role, msg: dict) -> None:
        if seat := self.seats.get(role):
            await self._quietly(seat.send(msg))

    async def broadcast(self, msg: dict) -> None:
        for role in ROLES:
            await self.send_to(role, msg)

    # ---- time ------------------------------------------------------------------------------------------

    @property
    def live(self) -> bool:
        return self.started_at is not None and not self.ended

    def now_ms(self) -> int:
        return 0 if self.started_at is None else max(0, round((self.clock() - self.started_at) * 1000))

    async def start(self) -> None:
        if self.started_at is not None or self.ended or len(self.seats) < 2:
            return
        self.started_at = self.clock()
        await self.broadcast({"type": "started"})
        for seat in list(self.seats.values()):
            await self._listen(seat)

    async def end(self) -> None:
        """Stops the transcript, not the call: the two of them usually want to talk it over."""
        if not self.live:
            return
        for seat in list(self.seats.values()):
            await self._finish_utterance(seat)
        self._final_work()
        self.ended = True
        for seat in list(self.seats.values()):
            await self._release(seat)
        self._note_soon()
        await self.broadcast({"type": "ended"})

    # ---- the transcript --------------------------------------------------------------------------------

    async def _listen(self, seat: Seat) -> None:
        if self.make_stt is None or seat.stt:
            return
        if limits.interviews.day_is_spent:
            await self.broadcast({"type": "notice", "message": "Today's transcription time is used up, so words aren't written down. The call itself still works."})
            return
        stt = self.make_stt(self.spoken)
        try:
            await stt.connect()
        except Exception:
            log.exception("speech recognition couldn't start for the %s", seat.role)
            await self.broadcast({"type": "notice", "message": f"{seat.name}'s words can't be written down right now. The call itself still works."})
            return
        seat.stt, seat.heard_from = stt, self.clock()
        seat.pump = asyncio.create_task(self._pump(seat, stt))

    async def _pump(self, seat: Seat, stt: SttStream) -> None:
        async for ev in stt.events():
            await self.on_stt(seat, ev)
        if self.live and self.seats.get(seat.role) is seat:
            await self.broadcast({"type": "notice", "message": f"The transcript of what {seat.name} says has stopped. Reloading the page restarts it."})

    async def on_audio(self, seat: Seat, pcm16: bytes) -> None:
        if not self.live:
            return
        if self.now_ms() > MAX_MINUTES * 60_000:
            await self.end()
        elif seat.stt:
            await seat.stt.send_audio(pcm16)

    async def on_stt(self, seat: Seat, ev: SttEvent) -> None:
        if not self.live:
            return
        if ev.kind in ("interim", "final") and ev.text:
            if seat.speaking_since is None:
                seat.speaking_since = self.now_ms()
            if ev.kind == "final":
                seat.parts.append(ev.text)
            said = " ".join(seat.parts if ev.kind == "final" else [*seat.parts, ev.text])
            await self.broadcast({"type": "hearing", "role": seat.role, "text": said[-400:]})
            if ev.speech_final or len(said) > MAX_TURN_CHARS:
                await self._finish_utterance(seat)
        elif ev.kind == "utterance_end" or (ev.kind == "final" and ev.speech_final):
            await self._finish_utterance(seat)

    async def _finish_utterance(self, seat: Seat) -> None:
        text, since = " ".join(seat.parts).strip(), seat.speaking_since
        seat.parts, seat.speaking_since = [], None
        if not self.live or since is None:
            return
        if not text or self._is_backchannel(seat.role, text):
            await self.broadcast({"type": "hearing", "role": seat.role, "text": ""})
            return
        await self._add(seat.role, text, since)

    def _is_backchannel(self, role: Role, text: str) -> bool:
        """A "mhm, right" while the other person is talking, which would cut their answer in two."""
        other = self.seats.get(self._other(role))
        words = "".join(c if c.isalpha() else " " for c in text.lower()).split()
        return bool(other and other.speaking_since is not None and len(words) <= 4 and all(w in BACKCHANNEL for w in words))

    async def _add(self, role: Role, text: str, start_ms: int) -> None:
        text = text[:4000]
        qid = self.question.id if self.question else None
        last = self.turns[-1] if self.turns else None
        joins = last is not None and not last.is_event and last.role == role and last.question_id == qid and len(last.text) + len(text) < MAX_TURN_CHARS
        if joins and start_ms - last.end_ms < MERGE_GAP_MS:
            last.text, last.end_ms = f"{last.text} {text}", max(self.now_ms(), last.end_ms)
            turn = last
        elif self.first_seq + len(self.turns) > MAX_TURNS:
            log.warning("room %s: the transcript is full", self.id)
            return
        else:
            turn = Turn(self.first_seq + len(self.turns), role, text, start_ms, max(self.now_ms(), start_ms), qid)
            self.turns.append(turn)
        if role == "candidate":
            self._attach_work(turn)
        await self.broadcast({"type": "line", **turn.view()})
        self._note_soon()

    # ---- questions, the editor and the board -----------------------------------------------------------

    async def ask(self, question_id: object) -> None:
        """The interviewer says which question they're asking. None: small talk, or the candidate's own questions."""
        q = next((q for q in self.guide if q.id == question_id), None)
        if not self.live or (question_id is not None and q is None) or q is self.question:
            return
        for seat in list(self.seats.values()):
            await self._finish_utterance(seat)
        if self._work():
            self._final_work()  # keep what was done on the problem they're leaving
        self.question = q
        if q:
            if q.id not in self.asked:
                self.asked.append(q.id)
            last = self.turns[-1] if self.turns else None
            if last and last.role == "interviewer" and self.now_ms() - last.end_ms < RETAG_MS:
                last.question_id = q.id
        self.code = self.saved_code = ""
        self.board, self.saved_board, self.drawing, self.run_result = Board(), Board(), None, None
        self._note_soon()
        await self.send_to("interviewer", {"type": "asked", "id": q.id if q else None})
        await self.broadcast({"type": "question", "prompt": q.prompt if q else None, "work": self._work()})

    def _work(self) -> dict | None:
        """What both of them see next to the call in coding and system design rounds."""
        if self.question is None:
            return None
        if self.round == "coding" and (p := problem_for(self.question.id)):
            return {"kind": "code", **for_browser(p, self.question.prompt), "hints": 0}
        if self.round == "system_design":
            return {"kind": "board", "question_id": self.question.id, "prompt": self.question.prompt}
        return None

    async def on_code(self, language: object, code: object) -> None:
        if not self.live or not isinstance(language, str) or language not in LANGUAGES or not isinstance(code, str) or not self._work():
            return
        self.language, self.code = language, code[:MAX_CODE_CHARS]
        await self.send_to("interviewer", {"type": "code", "language": self.language, "code": self.code})

    async def on_board(self, content: object, drawing: object) -> None:
        if not self.live or self.round != "system_design" or self.question is None or not isinstance(drawing, list):
            return
        try:
            board = Board.model_validate(content)
        except ValidationError:
            return
        self.board = board
        if len(json.dumps(drawing)) <= MAX_DRAWING_CHARS:
            self.drawing = drawing
            await self.send_to("interviewer", {"type": "drawing", "elements": drawing})

    def _attach_work(self, turn: Turn) -> None:
        if self.code and self.code != self.saved_code:
            turn.code, self.saved_code = {"language": self.language, "code": self.code}, self.code
        if self.board != self.saved_board:
            turn.board, self.saved_board = self.board.model_dump(exclude_defaults=False), self.board

    def _event(self, text: str, **work: dict) -> Turn:
        now = self.now_ms()
        turn = Turn(self.first_seq + len(self.turns), "candidate", text, now, now, self.question.id if self.question else None, **work)
        self.turns.append(turn)
        return turn

    def _final_work(self) -> None:
        problem = problem_for(self.question.id) if self.question and self.round == "coding" else None
        if problem and self.code and is_started(problem, self.language, self.code):
            self._event("Final code.", code={"language": self.language, "code": self.code, "event": "final"})
        if self.round == "system_design" and not self.board.empty:
            self._event("Final whiteboard.", board=self.board.model_dump() | {"event": "final", "elements": self.drawing or []})

    def on_run(self) -> None:
        if self.live and self.round == "coding" and self.question and self.code and not (self.run_task and not self.run_task.done()):
            self.run_task = asyncio.create_task(self._run())

    async def _run(self) -> None:
        question, language, code = self.question, self.language, self.code
        problem, now = problem_for(question.id), self.clock()
        if problem is None:
            return
        if self.runs >= MAX_RUNS or now - self.last_run_at < MIN_RUN_GAP_S:
            why = "You've used all your runs for this interview." if self.runs >= MAX_RUNS else "Wait a moment before running again."
            await self.send_to("candidate", {"type": "run_result", "status": "unavailable", "message": why})
            return
        self.runs, self.last_run_at = self.runs + 1, now
        try:
            result = await run_tests(problem, language, code, self._execute)
        except RunnerUnavailable:
            await self.send_to("candidate", {
                "type": "run_result", "status": "unavailable",
                "message": f"The runner for {LANGUAGES[language]} isn't answering. Trace an example out loud instead.",
            })
            return
        if self.question is not question or not self.live:
            return
        self.run_result = result.for_browser()
        self.saved_code = code
        tests = {"passed": result.passed, "total": result.total}
        ran = "it didn't compile" if result.status == "compile_error" else f"{result.passed} of {result.total} tests passed"
        turn = self._event(f"Ran the code: {ran}.", code={"language": language, "code": code, "event": "run", "tests": tests})
        await self.broadcast({"type": "run_result", **self.run_result})
        await self.broadcast({"type": "line", **turn.view()})
        # Only the interviewer hears what the hidden tests check.
        if result.failing:
            await self.send_to("interviewer", {"type": "failing", "checks": result.failing[:6]})

    async def _execute(self, language: str, source: str) -> Execution:
        """Python and JavaScript run in the candidate's own browser, the rest in the sandbox."""
        if language in BROWSER_LANGUAGES:
            self.local_id += 1
            self.local_run = asyncio.get_running_loop().create_future()
            await self.send_to("candidate", {"type": "run_local", "id": self.local_id, "language": language, "source": source})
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
        run = self.local_run
        if run is None or run.done() or data.get("id") != self.local_id:
            return
        status, stdout, message = data.get("status"), data.get("stdout"), data.get("message")
        ok = status in ("finished", "timeout", "crashed") and isinstance(stdout, str)
        run.set_result(Execution(status, stdout, message if isinstance(message, str) else "") if ok else None)

    # ---- notes -----------------------------------------------------------------------------------------

    def _note_soon(self) -> None:
        if self.take and not (self.notes_task and not self.notes_task.done()) and self._next_stretch():
            self.notes_task = asyncio.create_task(self._take_notes())

    def _next_stretch(self) -> list[Turn]:
        """The next turns worth a request: all of one question once it's over, or a long answer so far."""
        while self.noted < len(self.turns) and len(self.notes) < MAX_NOTES and self.clock() >= self.notes_retry_at:
            fresh = self.turns[self.noted :]
            stretch = list(itertools.takewhile(lambda t: t.question_id == fresh[0].question_id, fresh))
            current = self.question.id if self.question else None
            over = self.ended or len(stretch) < len(fresh) or fresh[0].question_id != current
            words = sum(len(t.text.split()) for t in stretch if t.role == "candidate" and not t.is_event)
            if words >= MIN_NOTE_WORDS and (over or self.clock() - max(self.noted_at, self.started_at or 0) >= NOTES_EVERY_S):
                return stretch
            if not over:
                break
            self.noted += len(stretch)  # too little was said to be worth it
        return []

    async def _take_notes(self) -> None:
        while stretch := self._next_stretch():
            question = next((q for q in self.guide if q.id == stretch[0].question_id), None)
            upto = self.noted + len(stretch)
            try:
                got = await self.take(self.round, question.prompt if question else "", [(t.role, t.text) for t in stretch])
            except Exception as e:
                log.warning("room %s: no notes this time: %r", self.id, e)
                self.notes_retry_at = self.clock() + NOTES_RETRY_S  # the same turns are covered by the next try
                return
            self.noted, self.noted_at = upto, self.clock()
            if got.points:
                note = {
                    "question": question.prompt if question else "", "at_ms": stretch[0].start_ms,
                    "points": [p.model_dump() for p in got.points], "follow_up": got.follow_up,
                }
                self.notes.append(note)
                await self.send_to("interviewer", {"type": "note", **note})

    # ---- messages --------------------------------------------------------------------------------------

    async def on_message(self, seat: Seat, data: dict) -> None:
        kind = data.get("type")
        if kind == "signal":
            # Between the two browsers; an answer to a connection that's gone would only confuse the new one.
            if data.get("call") == self.call and len(json.dumps(data.get("data"))) <= MAX_SIGNAL_CHARS:
                await self.send_to(self._other(seat.role), {"type": "signal", "call": self.call, "data": data.get("data")})
        elif kind == "reconnect":
            if data.get("call") == self.call:
                await self._announce()
        elif kind == "end":
            await self.end()
        elif kind == "next_room":
            if self.ended and isinstance(data.get("code"), str) and len(data["code"]) <= 40:
                await self.send_to(self._other(seat.role), {"type": "next_room", "code": data["code"]})
        elif seat.role == "interviewer":
            if kind == "start":
                await self.start()
            elif kind == "ask":
                await self.ask(data.get("id"))
        elif kind == "code":
            await self.on_code(data.get("language"), data.get("code"))
        elif kind == "run_code":
            await self.on_code(data.get("language"), data.get("code"))
            self.on_run()
        elif kind == "run_output":
            self.on_run_output(data)
        elif kind == "board":
            await self.on_board(data.get("board"), data.get("elements"))

    def export(self) -> dict:
        """For saving. Until the interview is over the latest turn may still grow, so it's left out."""
        turns = self.turns if self.ended else self.turns[:-1]
        return {
            "started": self.started_at is not None, "ended": self.ended, "elapsed_ms": self.now_ms(),
            "turns": [t.export() for t in turns], "question_ids": self.asked, "notes": self.notes,
        }


# ---- rooms and the way in ---------------------------------------------------------------------------------


class Rooms:
    def __init__(self, clock: Callable[[], float] = time.monotonic):
        self.clock = clock
        self.rooms: dict[str, Room] = {}
        self._tickets: dict[str, tuple[float, TicketRequest]] = {}

    def ticket(self, req: TicketRequest) -> str:
        """A one-use pass for one seat, so the browser never has to prove who it is to this service."""
        now = self.clock()
        self._tickets = {k: v for k, v in self._tickets.items() if v[0] > now}
        ticket = secrets.token_urlsafe(24)
        self._tickets[ticket] = (now + TICKET_TTL_S, req)
        return ticket

    def redeem(self, ticket: str) -> TicketRequest | None:
        expires, req = self._tickets.pop(ticket, (0.0, None))
        return req if req and expires > self.clock() else None

    def open(self, spec: RoomSpec, make: Callable[[RoomSpec], Room]) -> Room | None:
        now = self.clock()
        for rid, r in list(self.rooms.items()):
            if not r.seats and now - r.empty_since > KEEP_EMPTY_ROOM_S:
                del self.rooms[rid]
        if spec.room not in self.rooms:
            if len(self.rooms) >= MAX_ROOMS:
                return None
            self.rooms[spec.room] = make(spec)
        return self.rooms[spec.room]


rooms = Rooms()


class ExportRequest(BaseModel):
    room: str = Field(max_length=40)


NOTES_WAIT_S = 20.0


def build_router(make_stt: Callable[[str], SttStream], make_runner: Callable[[], Execute | None]) -> APIRouter:
    router = APIRouter()

    def make_room(spec: RoomSpec) -> Room:
        return Room(
            spec, make_stt if settings.deepgram_api_key else None, make_runner(),
            take_notes if settings.groq_api_key else None,
        )

    @router.post("/peer/tickets", dependencies=[Depends(require_service)])
    async def ticket(req: TicketRequest) -> dict:
        return {"ticket": rooms.ticket(req)}

    @router.post("/peer/export", dependencies=[Depends(require_service)])
    async def export(req: ExportRequest) -> dict:
        room = rooms.rooms.get(req.room)
        if room is None:
            raise HTTPException(status_code=404, detail="no such room")
        if room.ended and room.notes_task and not room.notes_task.done():
            await asyncio.wait([room.notes_task], timeout=NOTES_WAIT_S)
        return room.export()

    @router.websocket("/peer")
    async def peer_ws(ws: WebSocket) -> None:
        # Browsers don't apply CORS to WebSockets, so check the Origin ourselves.
        if ws.headers.get("origin") not in settings.cors_origin_list:
            await ws.close(code=1008)
            return
        await ws.accept()
        req = rooms.redeem(ws.query_params.get("ticket", ""))
        room = rooms.open(req, make_room) if req else None
        if room is None:
            await ws.send_json({"type": "refused", "message": "This link has expired. Join again." if not req else "The service is busy. Try again soon."})
            await ws.close(code=1008)
            return
        lock = asyncio.Lock()

        async def send(msg: dict) -> None:
            async with lock:
                await ws.send_json(msg)

        seat = await room.join(req.role, req.name, send)
        log.info("room %s: %s joined", room.id, req.role)
        allowed = limits.ClientMessages()
        try:
            while True:
                msg = await ws.receive()
                if msg["type"] == "websocket.disconnect":
                    break
                if room.seats.get(req.role) is not seat:
                    await ws.close(code=1000)
                    break
                if (audio := msg.get("bytes")) is not None:
                    if len(audio) <= MAX_AUDIO_BYTES and allowed.audio(len(audio)):
                        await room.on_audio(seat, audio)
                elif text := msg.get("text"):
                    if not allowed.message():
                        log.warning("room %s: the %s sent too many messages", room.id, req.role)
                        await ws.close(code=1008)
                        break
                    if data := limits.control_message(text):
                        await room.on_message(seat, data)
        except Exception as e:
            log.warning("room %s: the %s's connection broke: %r", room.id, req.role, e)
        finally:
            await room.leave(seat)
            log.info("room %s: %s left", room.id, req.role)

    return router
