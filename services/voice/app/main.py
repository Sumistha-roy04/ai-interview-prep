import base64
import logging

from fastapi import FastAPI, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .config import settings
from .tts import TtsProvider, build_provider

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("voice")

app = FastAPI(title="Interview Room voice service", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

_provider: TtsProvider | None = None


def get_provider() -> TtsProvider:
    global _provider
    if _provider is None:
        _provider = build_provider(settings.tts_provider, settings.kokoro_model_dir, settings.kokoro_voice)
    return _provider


class TtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=settings.max_tts_chars)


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
    return {"status": "ok", "tts_provider": settings.tts_provider}


@app.post("/tts", response_model=TtsResponse)
async def tts(req: TtsRequest) -> TtsResponse:
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="text is empty")
    try:
        speech = await run_in_threadpool(get_provider().synthesize, text)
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
