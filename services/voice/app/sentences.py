"""Cut a streaming LLM reply into speakable sentences, so TTS can start on the first one
while the model is still writing the rest."""

import re

# End of sentence: punctuation followed by whitespace, or glued straight onto the next capitalised word
# (some models emit "achieve?I hear you"). Hindi sentences end with a danda (।), and Hindi has no capitals.
_BOUNDARY = re.compile("([.!?।]+[\"')\\]]*)(\\s+|(?=[A-Z][a-z]|[\u0904-\u0939]))")
# Abbreviations that end with a period but don't end a sentence.
_ABBREV = ("e.g.", "i.e.", "mr.", "mrs.", "ms.", "dr.", "vs.", "etc.", "डॉ.")


_CLAUSE = re.compile(r"([,;:—])(\s+)")


class SentenceBuffer:
    """`first_clause_chars`: the very first chunk may end at a comma once it is this long, so the
    first audio starts sooner (TTS time grows with text length). Later chunks are whole sentences."""

    def __init__(self, min_chars: int = 12, first_clause_chars: int = 28) -> None:
        self.buf = ""
        self.min_chars = min_chars
        self.first_clause_chars = first_clause_chars
        self.emitted = False

    def push(self, delta: str) -> list[str]:
        """Add streamed text; return any sentences that are now complete."""
        self.buf += delta
        out: list[str] = []
        start = 0
        for m in _BOUNDARY.finditer(self.buf):
            candidate = self.buf[start : m.end(1)].strip()
            if len(candidate) < self.min_chars or candidate.lower().endswith(_ABBREV):
                continue
            out.append(candidate)
            start = m.end()
        self.buf = self.buf[start:]
        if not out and not self.emitted and self.first_clause_chars:
            for m in _CLAUSE.finditer(self.buf):
                if m.start() >= self.first_clause_chars:
                    out.append(self.buf[: m.end(1)].strip())
                    self.buf = self.buf[m.end() :]
                    break
        if out:
            self.emitted = True
        return out

    def flush(self) -> list[str]:
        rest = self.buf.strip()
        self.buf = ""
        return [rest] if rest else []


_ARROW = r"\s*(?:→|->|⇒|=>)\s*"
_HINDI_SUBS = [
    (re.compile(_ARROW), " से "),
    (re.compile(r"\s*≤\s*"), " ज़्यादा से ज़्यादा "),
    (re.compile(r"\s*≥\s*"), " कम से कम "),
]
_SPEECH_SUBS = [
    (re.compile(r"[\u2010\u2011\u2012\u2013]"), "-"),  # unusual hyphens trip up the phonemizer
    (re.compile(r"\s*\u2014\s*"), ", "),  # em dash -> spoken pause
    (re.compile(r"[\u2018\u2019]"), "'"),
    (re.compile(r"[\u201c\u201d]"), '"'),
    (re.compile(_ARROW), " to "),  # "1→4→5" is read as "1 to 4 to 5"
    (re.compile(r"\s*≤\s*"), " at most "),
    (re.compile(r"\s*≥\s*"), " at least "),
    (re.compile(r"[*_#`]+"), ""),  # stray markdown
    (re.compile(r"\s+"), " "),
]


def normalize_for_speech(text: str, language: str = "en") -> str:
    for pattern, repl in (_HINDI_SUBS if language == "hi" else []) + _SPEECH_SUBS:
        text = pattern.sub(repl, text)
    return text.strip()
