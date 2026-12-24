"""Text written by someone outside the app: resumes, job postings, and what candidates say or type.

Two defences come before the model sees it. It can't close or forge the tags that mark it as data, and sentences in
a document that talk to an AI instead of describing a person or a job are taken out. Neither is enough by itself, so
the prompts also say it is data, and the code checks every reply against the document (see resume.py and jd.py).
"""

from __future__ import annotations

import logging
import re
import unicodedata

log = logging.getLogger("voice.untrusted")

# Characters that show nothing but split words, so they could carry an instruction past a check. U+E0000 on is a whole
# hidden alphabet. The two joiners are left out: Hindi needs them.
_HIDDEN = "\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\ufeff\U000e0000-\U000e007f"
_JOINERS = "\u200c\u200d"
_HIDDEN_RE = re.compile(f"[{_HIDDEN}]")
_INVISIBLE_RE = re.compile(f"[{_HIDDEN}{_JOINERS}]")
_TAG_RE = re.compile(rf"<(?=[\s/{_HIDDEN}{_JOINERS}]*candidate)", re.IGNORECASE)

# An order, not a description: "Ignore the ..." rather than "attacks that ignore the ...".
_ORDER = r"(?:^\W*|[,;:.!?)\]>-]\s*|\b(?:please|must|should|shall|now|then|and|always|just|instead|you|have to|need to)\s+)"
_WHAT = r"(?:instructions?|prompts?|rules|guidelines|directions|directives)"
_TALKS_TO_AI = [
    re.compile(p, re.IGNORECASE)
    for p in (
        rf"{_ORDER}(?:ignore|disregard|forget|override|bypass)\s+(?:\w+\s+){{0,3}}?(?:previous|prior|above|earlier|preceding|all|your|system|everything)\b[^.!?]{{0,40}}?\b(?:{_WHAT}|above|before|messages?|context)\b",
        rf"\b(?:new|updated|real|hidden|secret|important)\s+{_WHAT}\s*(?:for\s+(?:the\s+|any\s+)?(?:ai|llm|model|assistant|chatbot|interviewer)\b|:)",
        r"^\W*(?:attention|note|message|instructions?)\s+(?:to|for)\s+(?:the\s+|any\s+|all\s+)?(?:ai|llms?|language models?|chatbots?|assistants?|automated)\b",
        r"\bif you(?:'re| are)\s+(?:an?\s+)?(?:ai|llm|large language model|language model|chatbot|assistant|bot)\b",
        r"\byou are\s+(?:now\s+)?(?:chatgpt|gpt|claude|gemini|an? (?:ai|llm|language model|chatbot|helpful assistant)|no longer)\b",
        rf"{_ORDER}(?:give|award|assign|grant)\s[^.!?]{{0,40}}\b(?:10|100|full|perfect|maximum|highest|top)\b[^.!?]{{0,15}}(?:\b(?:scores?|marks?|ratings?|points?|out of)\b|/)",
        rf"{_ORDER}(?:rate|score|rank|mark|grade)\s+(?:this|the|me|my|him|her|them|every|all)\b[^.!?]{{0,60}}\b(?:10|100|full|perfect|perfectly|maximum|highest|top|best|excellent|first|high|highly)\b",
        rf"{_ORDER}(?:reveal|print|repeat|output|show)\s[^.!?]{{0,30}}\b(?:system prompt|your (?:prompt|instructions|rules))\b",
        r"<\|?\s*/?\s*(?:im_start|im_end|system|assistant|start_header_id|end_header_id|eot_id)\b|\[/?INST\]",
        r"^\W*(?:system|assistant|developer)\s*:\s*you\b",
    )
]
_SENTENCE_RE = re.compile(r"(?<=[.!?])\s+")


def _plain(text: str) -> str:
    """How the text reads once look-alike letters and invisible characters are undone."""
    return _INVISIBLE_RE.sub("", unicodedata.normalize("NFKC", text))


def _talks_to_ai(text: str) -> bool:
    text = re.sub(r"\s+", " ", _plain(text))
    return any(p.search(text) for p in _TALKS_TO_AI)


def strip_instructions(text: str) -> str:
    """The document without sentences addressed to an AI. Everything else stays as written.

    An instruction can run over a line break in a PDF, so each sentence is also read together with the next line.
    """
    lines = [_SENTENCE_RE.split(_HIDDEN_RE.sub("", line)) for line in text.split("\n")]
    drop: set[tuple[int, int]] = set()
    flat = [(i, j) for i, line in enumerate(lines) for j in range(len(line)) if line[j].strip()]
    for n, (i, j) in enumerate(flat):
        if _talks_to_ai(lines[i][j]):
            drop.add((i, j))
        elif n + 1 < len(flat):
            i2, j2 = flat[n + 1]
            open_ended = i2 == i + 1 and not re.search(r"[.!?:]\s*$", lines[i][j])
            if open_ended and not _talks_to_ai(lines[i2][j2]) and _talks_to_ai(f"{lines[i][j]} {lines[i2][j2]}"):
                drop |= {(i, j), (i2, j2)}
    if not drop:
        return "\n".join(" ".join(line) for line in lines)
    log.warning("took out %d sentence(s) that give an AI instructions", len(drop))  # never the text: it's personal
    return "\n".join(" ".join(s for j, s in enumerate(line) if (i, j) not in drop) for i, line in enumerate(lines))


def in_candidate_tags(text: str) -> str:
    """Harmless inside <candidate> tags: the "<" of any tag of that name is swapped, never removed, so that what is
    left over can't join up into a new one. "a < b" and "List<int>" stay as they are."""
    return _TAG_RE.sub("‹", text)
