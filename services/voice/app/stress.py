"""Stress interviews: the same questions, run by an interviewer who interrupts, doubts and pushes back.

It's practice for staying composed, so the pressure is on the answers and never on the person, and the interviewer
drops the act at the end. What to press on changes with every reply: left to itself, a model repeats one trick.
"""

from __future__ import annotations

from . import hindi
from .interject import InterjectLimits
from .personas import Persona

PERSONAS = ("normal", "stress")

# More cut-ins than usual, but the checks that need the model stay as rare: its free daily quota is small.
STRESS_LIMITS = InterjectLimits(min_new_words=22, interject_gap_s=25.0, per_question=4, long_answer_s=50.0)

STYLE = """This is a stress interview, which the candidate chose, to practise staying composed. It overrides your usual
tone and any instruction here to be warm, friendly or reassuring:
- You're brisk, sceptical and hard to impress. Short sentences. No small talk, no thanks for answers, no comfort.
- Push back on what they say, also when it's right: ask for proof, name the weak spot, or take the opposite side and
  make them defend their choice. If they defend it well, don't give in warmly; say "Fine" or "Alright" and press on.
- If they fold and change a correct answer just because you doubted it, ask what made them change their mind.
- Never state something false as a fact to trick them. Doubt it with a question instead ("You're sure about that?").
- The pressure is on their answers, never on them. No insults, sarcasm, mockery or shouting, and nothing about their
  background, accent, looks, age, gender, college or grades.
- If they sound truly upset, or ask you to stop or slow down, drop the act at once: say kindly that the pressure is
  part of the format and they can take a moment, and be gentle from then on."""

# One per reply, in turn.
TACTICS = (
    "Doubt the main claim in their last answer and ask how they know.",
    "Ask for the number or the fact behind what they just said.",
    "Take the opposite side of a choice they made and make them defend it.",
    "Name the weakest part of their last answer in a few words and ask them to fix it.",
    "Ask what goes wrong if the main thing they rely on fails.",
    "Say that isn't what you asked, if it isn't, and ask it again more narrowly. Otherwise ask for a shorter version.",
)

CUT_INS = (
    "I'll stop you there. Give me the short version, one sentence.",
    "Hold on. You've been talking for a while and I haven't heard the answer yet. What is it?",
    "Let me cut in. What's the one thing I should take away from that?",
    "Okay, stop. Which part of that was the actual decision, and why?",
)

JUDGE_NOTE = """This is a stress interview, so cut in more readily than usual: also when they're vague, hedging,
repeating themselves, or making a claim without backing it up. Be blunt but never rude or personal, and skip the
apology ("Hold on.", "Wait, go back.")."""

DEBRIEF = "And just so you know, the pushback was part of the format, not a verdict on you."


def tactic(replies: int) -> str:
    return f"Pressure for this reply: {TACTICS[replies % len(TACTICS)]} Skip it if they seem upset or asked you to ease off."


def cut_in(count: int, language: str = "en") -> str:
    lines = hindi.STRESS_CUT_INS if language == "hi" else CUT_INS
    return lines[count % len(lines)]


def greeting(p: Persona, round_name: str) -> str:
    return (
        f"I'm {p.name}. This is your {round_name} round, and we don't have long, so keep your answers tight. "
        "Go ahead, tell me about yourself."
    )


def closing_line() -> str:
    return f"That's all from me. {DEBRIEF} You'll get your feedback shortly. Take care!"
