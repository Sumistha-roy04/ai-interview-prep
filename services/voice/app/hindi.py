"""Interviews in Hindi: what changes from English.

They're held the way tech interviews in India are: Hindi sentences with the technical words in English. Hindi is written
in Devanagari and English words in Latin letters, because the voice picks each word's pronunciation from its script.
The questions, notes and rubric stay in English for the model, which asks them in Hindi.

Set lines avoid verb forms that would guess the candidate's gender. The interviewers are women, so theirs are feminine.
"""

from __future__ import annotations

import re
import unicodedata

from .personas import Persona
from .question_bank import InterviewPlan

LANGUAGES = ("en", "hi")

NAMES = {"Maya": "माया", "Sarah": "सारा", "Nicole": "निकोल", "Jess": "जेस"}
VOICES = {"Maya": "hf_alpha", "Sarah": "hf_beta", "Nicole": "hf_beta", "Jess": "hf_alpha"}
DEFAULT_VOICE = "hf_alpha"

STYLE = """This interview is in Hindi. It overrides any instruction here to speak English:
- Say everything in natural, everyday spoken Hindi, the way engineers in India talk at work: Hindi sentences, with
  technical and office words in English ("database", "deadline", "approach"). Don't translate technical terms, and avoid
  bookish Hindi such as "संगणक" or "आँकड़ाकोष".
- Write Hindi words only in Devanagari and English words only in Latin letters, like: आपने यहाँ hash map क्यों चुना?
  Never write Hindi in Latin letters ("aapne kyun"), because the voice would mispronounce it.
- Your questions and notes are in English. Put them in Hindi in your own words. Quoted English examples of what to say
  show the tone, so say the same thing in Hindi.
- Address the candidate as "आप". You're a woman, so use feminine forms for yourself ("मैं पूछना चाहूँगी"). You don't
  know the candidate's gender: use forms that fit anyone ("बताइए", "आपने क्या किया"), not "कर रहे थे" or "कर रही थीं".
- The candidate may answer in Hindi, in English or in a mix, in either script. All are fine, and never a reason to rate
  them lower. Stay in Hindi yourself, unless they ask you to switch to English; then do so for the rest.
- Tags such as <Q1>, <R3>, <QA>, <H> and <END> stay exactly as shown."""

JUDGE_NOTE = """The interview is in Hindi, and the candidate may mix in English. Write "say" in everyday spoken Hindi: Hindi words in
Devanagari, technical words in English in Latin letters, and "आप" for the candidate."""

LONG_ANSWER = {
    "behavioral": "माफ़ कीजिए, बीच में रोक रही हूँ ताकि समय बचे। सीधे इस पर आइए कि आपने क्या किया और उसका नतीजा क्या रहा।",
    "other": "एक second रुकिए, ताकि हम आगे बढ़ सकें। अपना approach एक या दो वाक्य में बताइए।",
}

STRESS_CUT_INS = (
    "यहीं रुकिए। एक वाक्य में जवाब दीजिए।",
    "रुकिए। काफ़ी देर हो गई और मुझे अब तक जवाब नहीं मिला। जवाब क्या है?",
    "मैं बीच में रोक रही हूँ। इसमें सबसे ज़रूरी बात कौन सी है?",
    "ठीक है, बस। इसमें असली फ़ैसला कौन सा था, और क्यों?",
)
STRESS_DEBRIEF = "और एक बात, ये दबाव इस format का हिस्सा था, आपके बारे में कोई राय नहीं।"

# Said by the clock or when they start working without a word.
APPROACH = {
    "coding": "आगे बढ़ने से पहले अपना approach समझाइए। आप क्या करने की सोच रहे हैं, और ये काम क्यों करेगा?",
    "system_design": "आगे बढ़ने से पहले बताइए, आप क्या draw कर रहे हैं, और ये किन requirements के लिए है?",
}


def time_check(minutes: int) -> str:
    return f"समय का ध्यान दिला दूँ, इस सवाल के लिए क़रीब {minutes} मिनट बचे हैं। आप कहाँ तक पहुँचे?"


def give_hint(hint: str) -> str:
    """The prepared hints are in English, so the model puts them in Hindi."""
    return f"They asked for a hint. Give them exactly this one now, in Hindi, as a short question, and nothing more. Don't write <H>. The hint: {hint}"


def greeting(p: Persona, plan: InterviewPlan, round_name: str, stressful: bool = False) -> str:
    name = NAMES[p.name]
    if stressful:
        return f"मैं {name} हूँ। ये आपका {round_name} round है और समय कम है, तो जवाब छोटे रखिए। शुरू कीजिए, अपने बारे में बताइए।"
    if plan.round_type == "resume" and plan.job:
        return (
            f"नमस्ते, मैं {name} हूँ, और आज आपका interview मैं लूँगी। आपका resume और job description दोनों मेरे सामने हैं, "
            "तो हम दोनों पर बात करेंगे। शुरुआत में बताइए, इस role में आपको क्या अच्छा लगा?"
        )
    if plan.round_type == "resume":
        return (
            f"नमस्ते, मैं {name} हूँ, और आज आपका interview मैं लूँगी। आपका resume मेरे सामने है, तो आज हम उन्हीं चीज़ों पर बात करेंगे "
            "जो आपने बनाई हैं। शुरुआत में अपने background के बारे में बताइए।"
        )
    return (
        f"नमस्ते, मैं {name} हूँ, और आज आपका {round_name} round मैं लूँगी। समय निकालने के लिए शुक्रिया। "
        "शुरुआत में अपने बारे में थोड़ा बताइए।"
    )


def closing_line(stressful: bool = False) -> str:
    if stressful:
        return f"मेरी तरफ़ से बस इतना ही। {STRESS_DEBRIEF} आपका feedback थोड़ी देर में मिल जाएगा। नमस्ते!"
    return "आज समय देने के लिए बहुत शुक्रिया। आपका feedback थोड़ी देर में मिल जाएगा। अपना ध्यान रखिए, नमस्ते!"


# \b doesn't work next to vowel signs, which Python doesn't count as letters.
GOODBYE_RE = re.compile("धन्यवाद|शुक्रिया|नमस्ते|नमस्कार|अलविदा|शुभकामना|फिर मिल|ध्यान रखि")

_DEVANAGARI = "\u0900-\u0963\u0966-\u097f"
WORD_RE = re.compile(rf"[a-z0-9'{_DEVANAGARI}]+")
HAS_HINDI_RE = re.compile(f"[{_DEVANAGARI}]")


def fold(text: str) -> str:
    """One spelling for words that are written in more than one way, such as हूँ and हूं, or ज़रूरी and जरूरी."""
    text = unicodedata.normalize("NFD", text)
    return text.replace("\u0901", "\u0902").replace("\u093c", "")
