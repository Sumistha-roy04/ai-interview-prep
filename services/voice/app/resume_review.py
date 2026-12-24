"""Judges the bullet points of a resume and rewrites the weak ones.

The model rates how much each line shows and suggests better wording; the web app works out the scores
(apps/web/src/lib/resume/review.ts). A rewrite may only use facts from the entry the line belongs to, so one that
brings in a tool, a number or a bigger role is changed or dropped here.
"""

from __future__ import annotations

import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from .resume import _DATA_RULE, _NUMBER_RE, Grounding, Profile, _ask, _clip, _data
from .service_auth import require_service

router = APIRouter(dependencies=[Depends(require_service)])

MAX_BULLETS = 24  # a full two-page resume; keeps prompt and reply inside Groq's 8,000 tokens a minute
REVIEW_REPLY_TOKENS = 3_600

Section = Literal["experience", "projects", "skills", "education", "achievements", "overall"]


class BulletReview(BaseModel):
    id: int
    impact: int
    why: str
    rewrite: str


class Fix(BaseModel):
    section: Section
    fix: str


class Review(BaseModel):
    bullets: list[BulletReview]
    fixes: list[Fix]


class Line(BaseModel):
    """One bullet point, with everything the resume says about the entry it sits in."""

    section: Literal["experience", "projects", "achievements"]
    about: str
    text: str
    source: str


REVIEW_SYSTEM = f"""You review resumes for early-career software roles. Judge each numbered line on its own words.

bullets: one entry for every numbered line, with its id.
- impact, 1 to 5: 1 names a duty or topic only; 2 says what was built; 3 says what was built and how; 4 adds a clear
  purpose or result; 5 adds a measured result with enough context to believe it.
- why: the one thing that holds the line back, at most 15 words. Empty if impact is 5.
- rewrite: for impact 1 to 3, a stronger version of the same line, at most 28 words. Empty for 4 and 5.
  Start with a past-tense action verb, then what was done, then how, then the result.
  Use only facts from that line and its entry. You don't know anything else, so never add a tool, feature, number,
  user, result or bigger role. Where a fact is missing, leave a placeholder in square brackets that says what to fill in.
  Good: "Built the checkout API in Node.js, cutting order time from [time before] to [time after]."
  Bad: "Built a scalable checkout API with Redis, cutting order time by 40%."
  Never turn "helped" or "worked on" into "led" or "owned"; ask for their part instead: "[your part]".

fixes: 3 to 6 changes that would help this resume most, the most important first. Each names its section and says
exactly what to change, one or two sentences. Don't repeat the line rewrites, and don't invent facts.

{_DATA_RULE}"""

# Words that claim more than the original line may have said.
_BIGGER_ROLE = {"led", "owned", "managed", "headed", "spearheaded", "directed", "architected", "mentored", "pioneered"}
_SPELLED_NUMBERS = set(
    "two three four five six seven eight nine ten twelve twenty thirty forty fifty sixty seventy eighty ninety dozen "
    "dozens hundred hundreds thousand thousands million millions half halved doubled tripled quadrupled tenfold twice".split()
)
_PLACEHOLDER_RE = re.compile(r"\[[^\[\]]{0,80}\]")
_WORD_RE = re.compile(r"[A-Za-z][\w+#./-]*")


def lines_of(p: Profile) -> list[Line]:
    out = []
    for x in p.experience:
        source = "\n".join([x.role, x.organisation, *x.points])
        out += [Line(section="experience", about=x.organisation or x.role, text=t, source=source) for t in x.points]
    for x in p.projects:
        source = "\n".join([x.name, *x.tech, *x.points])
        out += [Line(section="projects", about=x.name, text=t, source=source) for t in x.points]
    out += [Line(section="achievements", about="Achievements", text=t, source=t) for t in p.achievements]
    return out[:MAX_BULLETS]


def clean_rewrite(rewrite: str, line: Line, skills: list[str]) -> str:
    """The rewrite with unknown figures turned into blanks, or "" when it says something the resume doesn't."""
    text = _clip(rewrite, 320)
    source = Grounding(line.source)
    # Text in square brackets is a blank for the candidate to fill in, so it isn't a claim.
    claims = _PLACEHOLDER_RE.sub(" ", text)
    words = _WORD_RE.findall(claims)
    lower = {w.lower().strip(".-/") for w in words}
    own = set(re.findall(r"[a-z]+", line.source.lower()))
    if lower & (_BIGGER_ROLE | _SPELLED_NUMBERS) - own:
        return ""
    # A name or a tool: capitals past the first letter of the sentence, or symbols such as C++ and CI/CD.
    names = [w.strip(".-/") for i, w in enumerate(words) if (w[0].isupper() and i > 0) or re.search(r"[A-Z+#\d]", w[1:])]
    if any(n and not source.has(n) for n in names):
        return ""
    if any(Grounding(claims).has(s) and not source.has(s) for s in skills):
        return ""  # true of the person, but not of this project or job
    parts = re.split(f"({_PLACEHOLDER_RE.pattern})", text)
    text = "".join(
        part if i % 2 else _NUMBER_RE.sub(lambda m: m[0] if m[0] in source.numbers else "[your number]", part)
        for i, part in enumerate(parts)
    )
    same = re.sub(r"\W+", " ", text).strip().lower() == re.sub(r"\W+", " ", line.text).strip().lower()
    return "" if same or len(text) < 20 else text


def clean_review(review: Review, lines: list[Line], p: Profile) -> tuple[list[dict], list[dict]]:
    skills = [i for s in p.skills for i in s.items]
    judged = {b.id: b for b in reversed(review.bullets)}  # the first entry wins when an id repeats
    bullets = []
    for i, line in enumerate(lines, 1):
        b = judged.get(i)
        impact = max(1, min(5, b.impact)) if b else None
        bullets.append({
            "section": line.section, "about": line.about, "text": line.text, "impact": impact,
            "why": _clip(b.why, 160) if b and impact != 5 else "",
            "rewrite": clean_rewrite(b.rewrite, line, skills) if b and impact and impact < 4 else "",
        })
    known = Grounding(p.model_dump_json(exclude={"claims"}))
    fixes = [
        {"section": f.section, "fix": _clip(_NUMBER_RE.sub(lambda m: m[0] if m[0] in known.numbers else "[number]", f.fix), 300)}
        for f in review.fixes if len(f.fix.strip()) >= 10
    ][:6]
    return bullets, fixes


def review_prompt(p: Profile, lines: list[Line]) -> str:
    out, about = [p.headline], None
    for i, line in enumerate(lines, 1):
        if (line.section, line.about) != about:
            about = (line.section, line.about)
            tech = next((x.tech for x in p.projects if line.section == "projects" and x.name == line.about), [])
            out.append(f"\n{line.section}: {line.about}" + (f" (built with {', '.join(tech)})" if tech else ""))
        out.append(f"{i}. {line.text}")
    out.append("\nskills: " + ("; ".join(f"{s.category}: {', '.join(s.items)}" for s in p.skills) or "none listed"))
    out.append("education: " + ("; ".join(" ".join([e.degree, e.institution, e.dates, e.details]) for e in p.education) or "none listed"))
    return _data("\n".join(out))


class ReviewRequest(BaseModel):
    profile: Profile


@router.post("/resume/review")
async def resume_review(req: ReviewRequest) -> dict:
    lines = lines_of(req.profile)
    if not lines:
        raise HTTPException(status_code=422, detail="no bullet points to review")
    review, used = await _ask(
        [
            {"role": "system", "content": REVIEW_SYSTEM},
            {"role": "user", "content": f"<resume>\n{review_prompt(req.profile, lines)}\n</resume>"},
        ],
        "resume_review", Review, REVIEW_REPLY_TOKENS,
    )
    assert isinstance(review, Review)
    bullets, fixes = clean_review(review, lines, req.profile)
    if sum(b["impact"] is not None for b in bullets) * 2 < len(bullets):
        raise HTTPException(status_code=502, detail="the model skipped most lines")
    return {"bullets": bullets, "fixes": fixes, "model": used}
