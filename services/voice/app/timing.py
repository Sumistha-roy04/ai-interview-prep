"""Word timings for TalkingHead lip-sync.

Kokoro returns audio but no word timestamps. We synthesize sentence by sentence, so each
sentence's real duration is known, then spread that duration over its words, weighted by
length with a pause after punctuation. Mirrors apps/web/src/lib/speech/timing.ts.
"""

import re
import unicodedata
from dataclasses import dataclass, field

PAUSE_WEIGHT = {",": 2, ";": 3, ":": 3, ".": 4, "!": 4, "?": 4, "।": 4}
_SENTENCE_RE = re.compile(r"(?<=[.!?।])\s+")
_VIRAMA = "\u094d"  # joins two consonants in Hindi, silent by itself


@dataclass
class WordTimings:
    words: list[str] = field(default_factory=list)
    wtimes: list[int] = field(default_factory=list)
    wdurations: list[int] = field(default_factory=list)

    def extend(self, other: "WordTimings", offset_ms: float) -> None:
        self.words += other.words
        self.wtimes += [round(t + offset_ms) for t in other.wtimes]
        self.wdurations += other.wdurations


def split_sentences(text: str) -> list[str]:
    return [s.strip() for s in _SENTENCE_RE.split(text.strip()) if s.strip()]


def spoken_length(word: str) -> int:
    """Letters, plus Hindi vowel signs, which Python doesn't count as letters."""
    return sum(1 for c in word if c.isalnum() or c in "_'" or (c != _VIRAMA and unicodedata.category(c)[0] == "M"))


def estimate_word_timings(text: str, total_ms: float, lengths: list[int] | None = None) -> WordTimings:
    """`lengths`: how long each word is when spoken, such as its number of phonemes. Guessed from the spelling without it."""
    words = text.split()
    if not words:
        return WordTimings()
    if lengths is None or len(lengths) != len(words):
        lengths = [spoken_length(w) for w in words]
    spoken = [max(1, n) for n in lengths]
    pauses = [PAUSE_WEIGHT.get(w[-1], 0) for w in words]
    ms_per_unit = total_ms / (sum(spoken) + sum(pauses))

    out = WordTimings(words=words)
    t = 0.0
    for s, p in zip(spoken, pauses):
        out.wtimes.append(round(t))
        d = s * ms_per_unit
        out.wdurations.append(round(d))
        t += d + p * ms_per_unit
    return out
