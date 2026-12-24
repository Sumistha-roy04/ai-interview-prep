"""What the shared editor (coding rounds) and the shared whiteboard (system design rounds) have in common.

In both, the candidate works on something the interviewer can see, so they can be silent for minutes, think
aloud without wanting an answer, and need the clock called for them.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from .hindi import NAMES

WORKING_S = 8.0  # edits this recent mean they're busy, so thinking aloud doesn't need a reply
HELD_REPLY_S = 12.0  # ...until they've been still for this long after saying something
HISTORY_MESSAGES = 30  # these rounds are long; older messages are dropped to stay inside the model's token limit

_NEEDS_REPLY_RE = re.compile(
    r"\?|\b(hint|stuck|help|done|finished|i'm ready|does that|is that|can i|could i|should i|what do you think|"
    r"what if|let me know|that's it|that's my|madad|samajh nahi|ho gaya|kya main|sahi hai|bataiye)\b"
    r"|हिंट|हिन्ट|मदद|अटक|समझ नहीं|हो गया|हो गई|क्या मैं|क्या हम|क्या य[हे]|क्या लगता|सही है|बताइए|बता दीजिए",
    re.IGNORECASE,
)


def needs_reply(text: str, interviewer: str) -> bool:
    """Whether something said while working is meant for the interviewer rather than thinking aloud."""
    return bool(_NEEDS_REPLY_RE.search(text)) or any(
        name.lower() in text.lower() for name in (interviewer, NAMES.get(interviewer, interviewer))
    )


@dataclass
class Workspace:
    last_edit_at: float = -1e9
    held_since: float | None = None  # said something while working that hasn't been answered
    explained: bool = False  # has said something since the question was shown
    asked_approach: bool = False
    warned_time: bool = False
    called_time: bool = False

    approach_line = ""  # said once if they start working without a word

    @property
    def shown(self) -> bool:
        """Whether the question is on their screen."""
        raise NotImplementedError

    @property
    def has_work(self) -> bool:
        """Enough on it that an interviewer would want to hear the plan."""
        raise NotImplementedError

    def note(self, now: float) -> str:
        """What is on it, for the interviewer's private note."""
        raise NotImplementedError

    def is_working(self, now: float) -> bool:
        return now - self.last_edit_at < WORKING_S

    @property
    def wants_approach(self) -> bool:
        return self.shown and not self.explained and not self.asked_approach and self.has_work
