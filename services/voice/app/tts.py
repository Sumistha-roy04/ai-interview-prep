"""Text-to-speech providers behind one interface, so week 3 can add Deepgram Aura-2 or
ElevenLabs (which return real word timestamps) without touching the API layer."""

from __future__ import annotations

import io
import logging
import re
import threading
import time
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import numpy as np
import soundfile as sf

from .timing import WordTimings, estimate_word_timings, split_sentences

log = logging.getLogger(__name__)
logging.getLogger("phonemizer").setLevel(logging.ERROR)  # warns about every sentence that has English words in it

KOKORO_BASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
KOKORO_FILES = ("kokoro-v1.0.int8.onnx", "voices-v1.0.bin")
SENTENCE_GAP_S = 0.25
WAV_HEADER = 44  # bytes; what follows is 16-bit mono sound
# In Hindi text the phonemizer marks English words as "(en)...(hi)". Kokoro would say those marks out loud.
_SWITCH_RE = re.compile(r"\([a-z]{2}\)")


@dataclass
class Speech:
    wav_bytes: bytes
    sample_rate: int
    timings: WordTimings
    provider: str
    synth_ms: int

    @property
    def seconds(self) -> float:
        return max(0, len(self.wav_bytes) - WAV_HEADER) / 2 / self.sample_rate


class TtsProvider(Protocol):
    name: str

    def synthesize(self, text: str, voice: str | None = None) -> Speech: ...


def to_wav(samples: np.ndarray, sample_rate: int) -> bytes:
    buf = io.BytesIO()
    sf.write(buf, samples, sample_rate, format="WAV", subtype="PCM_16")
    return buf.getvalue()


def hindi_phonemes(phonemize: Callable[[str, str], str], text: str) -> str:
    """Words in Latin letters come out in English, the rest in Hindi."""
    return _SWITCH_RE.sub("", phonemize(text.replace("।", "."), "hi"))


class KokoroProvider:
    """Free, local, CPU-friendly TTS (Kokoro 82M, int8). Model files (~120 MB) download on first use."""

    name = "kokoro"

    def __init__(self, model_dir: str, voice: str) -> None:
        self.model_dir = Path(model_dir)
        self.voice = voice
        self._kokoro = None
        self._lock = threading.Lock()

    def _ensure_model(self):
        with self._lock:
            if self._kokoro is None:
                self.model_dir.mkdir(parents=True, exist_ok=True)
                for name in KOKORO_FILES:
                    path = self.model_dir / name
                    if not path.exists():
                        log.info("downloading %s", name)
                        tmp = path.with_suffix(path.suffix + ".part")
                        urllib.request.urlretrieve(KOKORO_BASE + name, tmp)
                        tmp.rename(path)
                from kokoro_onnx import Kokoro

                self._kokoro = Kokoro(str(self.model_dir / KOKORO_FILES[0]), str(self.model_dir / KOKORO_FILES[1]))
            return self._kokoro

    def synthesize(self, text: str, voice: str | None = None) -> Speech:
        kokoro = self._ensure_model()
        t0 = time.perf_counter()
        chunks: list[np.ndarray] = []
        timings = WordTimings()
        offset_ms = 0.0
        sample_rate = 24000
        for sentence in split_sentences(text):
            voice = voice or self.voice
            lengths = None
            if voice.startswith("h"):  # Kokoro's Hindi voices are hf_* and hm_*
                phonemes = hindi_phonemes(kokoro.tokenizer.phonemize, sentence)
                lengths = [len(p) for p in phonemes.split()]
                samples, sample_rate = kokoro.create(phonemes, voice=voice, speed=1.0, is_phonemes=True)
            else:
                samples, sample_rate = kokoro.create(sentence, voice=voice, speed=1.0, lang="en-us")
            dur_ms = len(samples) / sample_rate * 1000
            timings.extend(estimate_word_timings(sentence, dur_ms, lengths), offset_ms)
            chunks.append(samples)
            gap = np.zeros(int(SENTENCE_GAP_S * sample_rate), dtype=np.float32)
            chunks.append(gap)
            offset_ms += dur_ms + SENTENCE_GAP_S * 1000
        audio = np.concatenate(chunks) if chunks else np.zeros(1, dtype=np.float32)
        return Speech(
            wav_bytes=to_wav(audio, sample_rate),
            sample_rate=sample_rate,
            timings=timings,
            provider=self.name,
            synth_ms=round((time.perf_counter() - t0) * 1000),
        )


def build_provider(name: str, model_dir: str, voice: str) -> TtsProvider:
    if name == "kokoro":
        return KokoroProvider(model_dir, voice)
    raise ValueError(f"Unknown TTS provider: {name}")
