import asyncio
import base64
import logging
import time
import uuid
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, ValidationError

from .coding import LANGUAGES
from .config import settings
from .evaluation import EvaluateRequest, evaluate
from .hindi import DEFAULT_VOICE as HINDI_VOICE, LANGUAGES as SPOKEN_LANGUAGES
from .jd import router as jd_router
from .limits import ClientMessages, Refused, client_of, control_message, interviews, limit_tts
from .llm import GroqLLM
from .llm_json import QuotaExhausted
from .monitoring import start_monitoring
from .peer import build_router as build_peer_router
from .plans import plans
from .question_bank import build_plan
from .resume import router as resume_router
from .resume_review import router as review_router
from .runner import Judge0
from .service_auth import require_service
from .session import InterviewSession
from .speech_queue import speech_queue
from .stress import PERSONAS
from .stt import DeepgramStream
from .tts import TtsProvider, build_provider
from .whiteboard import Board, look_at

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("voice")
start_monitoring()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Load the TTS model before the first interview so the greeting isn't slow.
    try:
        await run_in_threadpool(get_provider().synthesize, "Hello.")
    except Exception:
        log.exception("tts warm-up failed")
    yield


app = FastAPI(title="Interview Room voice service", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

app.include_router(resume_router)
app.include_router(review_router)
app.include_router(jd_router)

_provider: TtsProvider | None = None


def get_provider() -> TtsProvider:
    global _provider
    if _provider is None:
        _provider = build_provider(settings.tts_provider, settings.kokoro_model_dir, settings.kokoro_voice)
    return _provider


class TtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=settings.max_tts_chars)
    language: Literal["en", "hi"] = "en"


class TtsResponse(BaseModel):
    audio_b64: str
    sample_rate: int
    words: list[str]
    wtimes: list[int]
    wdurations: list[int]
    provider: str
    synth_ms: int


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "tts_provider": settings.tts_provider, "live": settings.live_enabled}


@app.get("/plan")
def plan_preview(company: str = "general", round: str = "behavioral", difficulty: int = 3, seed: int | None = None, topic: str | None = None) -> dict:
    """Preview the questions an interview would use (handy for debugging and the README)."""
    try:
        plan = build_plan(company, round, difficulty, seed, topic=topic)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    # The interviewer's private notes (hints, expected solutions) stay server-side.
    questions = [{k: v for k, v in q.__dict__.items() if k != "notes"} for q in plan.questions]
    return {"company": plan.company, "round": plan.round_type, "questions": questions}


@app.post("/tts", response_model=TtsResponse, dependencies=[Depends(limit_tts)])
async def tts(req: TtsRequest) -> TtsResponse:
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="text is empty")
    try:
        speech = await speech_queue.speak(get_provider(), text, HINDI_VOICE if req.language == "hi" else None)
    except Exception:
        log.exception("tts failed")
        raise HTTPException(status_code=502, detail="speech synthesis failed")
    log.info("tts provider=%s chars=%d synth_ms=%d", speech.provider, len(text), speech.synth_ms)
    return TtsResponse(
        audio_b64=base64.b64encode(speech.wav_bytes).decode("ascii"),
        sample_rate=speech.sample_rate,
        words=speech.timings.words,
        wtimes=speech.timings.wtimes,
        wdurations=speech.timings.wdurations,
        provider=speech.provider,
        synth_ms=speech.synth_ms,
    )


@app.post("/evaluate", dependencies=[Depends(require_service)])
async def evaluate_interview(req: EvaluateRequest) -> dict:
    """Scores a finished interview. Called by the web server, never by the browser."""
    if not settings.groq_api_key:
        raise HTTPException(status_code=503, detail="GROQ_API_KEY is not set")
    started = time.monotonic()
    try:
        result = await evaluate(req, execute=make_runner())
    except QuotaExhausted as e:
        wait = max(1, round(e.retry_after_s))
        raise HTTPException(status_code=429, detail="model quota used up", headers={"Retry-After": str(wait)})
    except Exception:
        log.exception("evaluation failed")
        raise HTTPException(status_code=502, detail="evaluation failed")
    log.info(
        "evaluated %s round: %d turns, scored=%s, models=%s, %.1f s",
        req.round, len(req.turns), result["scored"], result.get("models"), time.monotonic() - started,
    )
    return result


def make_stt(language: str = "en"):
    return DeepgramStream(
        settings.deepgram_api_key, settings.deepgram_model, settings.endpointing_ms, settings.utterance_end_ms,
        language=settings.deepgram_hindi_language if language == "hi" else "en",
    )


def make_llm():
    fallbacks = [m for m in (settings.groq_fallback_model, settings.groq_spare_model) if m]
    return GroqLLM(settings.groq_api_key, settings.groq_model, fallbacks)


def make_judge():
    """The fast model that decides, mid-answer, whether to cut in. Off with INTERJECTIONS_ENABLED=false."""
    if not settings.interjections_enabled:
        return None
    model = settings.groq_spare_model or settings.groq_fallback_model
    return GroqLLM(settings.groq_api_key, model, None, max_tokens=220, temperature=0.2)


def make_runner():
    return Judge0(settings.judge0_url, settings.judge0_api_key) if settings.judge0_url else None


# Looked up on each call, so tests can put stand-ins in their place.
app.include_router(build_peer_router(lambda language: make_stt(language), lambda: make_runner()))

MAX_FRAME_BYTES = 64_000  # ~2 s of 16 kHz PCM16; anything bigger is not a mic frame


@app.websocket("/session")
async def session_ws(ws: WebSocket) -> None:
    """Live interview. Client sends binary PCM16 mono 16 kHz frames plus JSON control messages
    ({"type": "playback_done"} | {"type": "stop"} | {"type": "text_answer"}, in coding rounds {"type": "code"},
    {"type": "run_code"}, {"type": "run_output"} and {"type": "hint"}, and in system design rounds {"type": "board"}
    and {"type": "board_picture"}); server sends JSON events (see session.py)."""
    # Browsers don't apply CORS to WebSockets, so check the Origin ourselves.
    origin = ws.headers.get("origin")
    if origin not in settings.cors_origin_list:
        await ws.close(code=1008)
        return
    await ws.accept()
    if not settings.live_enabled:
        await ws.send_json({"type": "ready", "live": False})
        await ws.close()
        return

    try:
        place = interviews.open(client_of(ws.headers, ws.client.host if ws.client else None))
    except Refused as e:
        log.warning("refused an interview: %s", e)
        await ws.send_json({"type": "ready", "live": False, "reason": str(e)})
        await ws.close(code=1013)
        return
    try:
        await run_interview(ws)
    finally:
        interviews.close(place)


async def run_interview(ws: WebSocket) -> None:
    send_lock = asyncio.Lock()

    async def send(msg: dict) -> None:
        async with send_lock:
            await ws.send_json(msg)

    q = ws.query_params
    persona, language = q.get("persona", "normal"), q.get("language", "en")
    quick = q.get("quick") == "1" and not q.get("plan")
    try:
        if language not in SPOKEN_LANGUAGES:
            raise ValueError(f"unknown interview language: {language}")
        if persona not in PERSONAS:
            raise ValueError(f"unknown interviewer style: {persona}")
        if plan_id := q.get("plan"):
            # Made ahead of time by the web server (see resume.py).
            plan = plans.get(plan_id)
            if plan is None:
                raise ValueError("This interview link has expired. Start it again from your resume.")
        else:
            difficulty = int(q.get("difficulty", "3"))
            plan = build_plan(q.get("company", "general"), q.get("round", "behavioral"), difficulty, topic=q.get("topic"), quick=quick)
    except ValueError as e:
        await ws.send_json({"type": "error", "message": str(e)})
        await ws.close(code=1008)
        return

    stt = make_stt(language)
    try:
        await stt.connect()
    except Exception:
        log.exception("deepgram connect failed")
        await ws.send_json({"type": "ready", "live": False, "reason": "Speech recognition isn't answering right now."})
        await ws.close()
        return

    minutes = settings.quick_interview_minutes if quick else {
        "coding": settings.coding_interview_minutes, "system_design": settings.design_interview_minutes,
    }.get(plan.round_type, settings.interview_minutes)
    session = InterviewSession(
        send, stt, make_llm(), get_provider(), plan=plan, minutes=minutes, judge=make_judge(), runner=make_runner(),
        stressful=persona == "stress", look=look_at if settings.groq_vision_model else None, language=language,
    )

    sid = uuid.uuid4().hex[:8]
    started = time.monotonic()
    last_audio = [time.monotonic()]
    log.info("session %s opened: %s %s difficulty %s, %s, %s", sid, plan.company, plan.round_type, plan.difficulty, persona, language)

    async def pump_stt() -> str:
        async for ev in stt.events():
            await session.on_stt_event(ev)
        try:
            await send({"type": "error", "message": "Speech recognition disconnected. Please rejoin the interview."})
        except Exception:
            pass
        return "speech recognition stream ended"

    async def watch_audio() -> str:
        # Not a reason to end the session, but the first thing to check when an interview "freezes".
        warned = False
        while True:
            await asyncio.sleep(5)
            silent = time.monotonic() - last_audio[0]
            if silent > 15 and not warned:
                log.warning("session %s: no audio from the browser for %.0f s", sid, silent)
                warned = True
            elif silent < 5:
                warned = False

    async def tick() -> str:
        # Some of what an interviewer does isn't a reply to anything: noticing silence, or the time.
        while True:
            await asyncio.sleep(1)
            await session.on_tick()

    allowed = ClientMessages()

    async def pump_client() -> str:
        while True:
            msg = await ws.receive()
            if msg["type"] == "websocket.disconnect":
                return f"browser disconnected ({msg.get('code')})"
            if msg.get("bytes") is not None:
                if len(msg["bytes"]) <= MAX_FRAME_BYTES and allowed.audio(len(msg["bytes"])):
                    last_audio[0] = time.monotonic()
                    await session.on_audio(msg["bytes"])
            elif msg.get("text"):
                if not allowed.message():
                    return "browser sent too many messages"
                data = control_message(msg["text"])
                if data is None:
                    log.warning("session %s: ignored a malformed message", sid)
                elif data.get("type") == "playback_done":
                    session.on_playback_done()
                elif data.get("type") == "text_answer" and isinstance(data.get("text"), str):
                    if allowed.answer():
                        await session.on_text_answer(data["text"])
                elif data.get("type") in ("code", "run_code"):
                    language, code = data.get("language"), data.get("code")
                    if isinstance(language, str) and language in LANGUAGES and isinstance(code, str):
                        session.on_code(language, code)
                        if data["type"] == "run_code":
                            session.on_run()
                elif data.get("type") == "run_output":
                    session.on_run_output(data)
                elif data.get("type") == "hint":
                    await session.on_hint()
                elif data.get("type") == "board":
                    try:
                        session.on_board(Board.model_validate(data.get("board")))
                    except ValidationError:
                        log.warning("session %s: ignored a malformed board", sid)
                elif data.get("type") == "board_picture":
                    session.on_picture(data.get("id"), data.get("image"))
                elif data.get("type") == "stop":
                    return "candidate left"

    tasks: list[asyncio.Task[str]] = []
    reason = "time limit reached"
    try:
        await session.start()
        tasks = [asyncio.create_task(pump()) for pump in (pump_stt, pump_client, watch_audio, tick)]
        done, _ = await asyncio.wait(
            tasks, timeout=max(settings.max_session_minutes, minutes + 5) * 60, return_when=asyncio.FIRST_COMPLETED
        )
        for t in done:
            if t.exception() is not None:
                reason = f"error: {t.exception()!r}"
                log.error("session %s task failed", sid, exc_info=t.exception())
            else:
                reason = t.result()
    except WebSocketDisconnect:
        reason = "browser disconnected"
    finally:
        for t in tasks:
            t.cancel()
        log.info("session %s closed after %.0f s, %d turns: %s", sid, time.monotonic() - started, session.state.turn, reason)
        await session.close()
        try:
            await ws.close()
        except Exception:
            pass
