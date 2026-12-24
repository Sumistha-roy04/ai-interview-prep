/**
 * Turns saved activity into the dashboard's numbers. Pure functions: nothing here reads the clock,
 * the database or a model, and nothing invents a value. No data gives null or an empty list.
 */
import { addDays, daysBetween, weekStart } from "./dates";
import { isTechnical, roundLabel, RUBRIC_LABELS, topicLabel } from "./labels";
import type { InterviewRecord, ReportRecord, RubricKey } from "./types";

type Scored = InterviewRecord & { report: ReportRecord };

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round = (x: number | null) => (x === null ? null : Math.round(x));

/** Newest first, whatever order the caller had. */
export const scored = (interviews: InterviewRecord[]): Scored[] =>
  interviews.filter((i): i is Scored => i.report !== null).sort((a, b) => b.at.getTime() - a.at.getTime());

/** Days on which the student answered at least one question, plus any others given (days with a ticked task). */
export const activeDays = (interviews: InterviewRecord[], others: string[] = []) =>
  new Set([...interviews.filter((i) => i.answersGiven > 0).map((i) => i.day), ...others]);

export type Readiness = {
  score: number;
  parts: { id: "performance" | "coverage" | "consistency"; label: string; value: number; weight: number; detail: string }[];
  /** Too few interviews for the number to be steady. */
  early: boolean;
  basedOn: number;
};

const RECENT = 5;
const RECENCY_DECAY = 0.8;
const COVERAGE_TARGET = 4;
const ACTIVE_DAYS_TARGET = 6;
const CONSISTENCY_WINDOW = 14;
const EARLY_BELOW = 3;

/**
 * Readiness = 70% recent interview scores (newest count most) + 15% variety of rounds
 * + 15% regular practice. Null until an interview has been scored.
 */
export function readiness(interviews: InterviewRecord[], today: string): Readiness | null {
  const all = scored(interviews);
  if (!all.length) return null;
  const recent = all.slice(0, RECENT);
  let sum = 0;
  let weights = 0;
  recent.forEach((i, n) => {
    const w = RECENCY_DECAY ** n;
    sum += i.report.overall * w;
    weights += w;
  });
  const performance = sum / weights;
  const rounds = new Set(all.map((i) => i.round)).size;
  const days = [...activeDays(interviews)].filter((d) => {
    const ago = daysBetween(d, today);
    return ago >= 0 && ago < CONSISTENCY_WINDOW;
  }).length;
  const parts: Readiness["parts"] = [
    {
      id: "performance",
      label: "Interview scores",
      value: Math.round(performance),
      weight: 0.7,
      detail: recent.length === 1 ? "Your 1 scored interview" : `Your last ${recent.length} scored interviews, newest counts most`,
    },
    {
      id: "coverage",
      label: "Round variety",
      value: Math.round((Math.min(rounds, COVERAGE_TARGET) / COVERAGE_TARGET) * 100),
      weight: 0.15,
      detail: rounds > COVERAGE_TARGET ? `${rounds} different rounds scored` : `${rounds} of ${COVERAGE_TARGET} different rounds scored`,
    },
    {
      id: "consistency",
      label: "Regular practice",
      value: Math.round((Math.min(days, ACTIVE_DAYS_TARGET) / ACTIVE_DAYS_TARGET) * 100),
      weight: 0.15,
      detail: `Practised on ${days} of the last ${CONSISTENCY_WINDOW} days`,
    },
  ];
  return {
    score: Math.round(parts.reduce((s, p) => s + p.value * p.weight, 0)),
    parts,
    early: all.length < EARLY_BELOW,
    basedOn: all.length,
  };
}

export type Streak = { current: number; best: number; practisedToday: boolean; week: { day: string; active: boolean }[] };

/** A streak survives until the end of the next day, so today being empty doesn't break it yet. */
export function streak(days: Set<string>, today: string): Streak {
  const practisedToday = days.has(today);
  let current = 0;
  for (let d = practisedToday ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) current++;
  let best = 0;
  for (const d of days) {
    if (days.has(addDays(d, -1))) continue;
    let n = 1;
    while (days.has(addDays(d, n))) n++;
    best = Math.max(best, n);
  }
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((day) => ({ day, active: days.has(day) }));
  return { current, best, practisedToday, week };
}

export type Skill = { id: string; label: string; score: number; samples: number; change: number | null; round?: string };

/** Splits samples (newest first) in half to show the direction. Needs 4 so one answer can't look like a trend. */
function trend(newestFirst: number[]): number | null {
  if (newestFirst.length < 4) return null;
  const half = Math.floor(newestFirst.length / 2);
  return Math.round(mean(newestFirst.slice(0, half))! - mean(newestFirst.slice(half))!);
}

function byTopic(interviews: InterviewRecord[], keep: (round: string) => boolean): Skill[] {
  const topics = new Map<string, { scores: number[]; round: string }>();
  for (const i of scored(interviews)) {
    if (!keep(i.round)) continue;
    for (const a of i.answers) {
      if (!a.topic) continue;
      const t = topics.get(a.topic) ?? { scores: [], round: i.round };
      t.scores.push(a.score);
      topics.set(a.topic, t);
    }
  }
  return [...topics].map(([id, t]) => ({
    id,
    label: topicLabel(id),
    score: Math.round(mean(t.scores)!),
    samples: t.scores.length,
    change: trend(t.scores),
    round: t.round,
  }));
}

/** Every topic answered so far, from any round. */
export const topicScores = (interviews: InterviewRecord[]): Skill[] => byTopic(interviews, () => true);

export type TechnicalSkills = { overall: number | null; rounds: Skill[]; topics: Skill[] };

export function technicalSkills(interviews: InterviewRecord[]): TechnicalSkills {
  const tech = scored(interviews).filter((i) => isTechnical(i.round));
  const rounds = [...new Set(tech.map((i) => i.round))].map((r) => {
    const scores = tech.filter((i) => i.round === r).map((i) => i.report.overall);
    return { id: r, label: roundLabel(r), score: Math.round(mean(scores)!), samples: scores.length, change: trend(scores), round: r };
  });
  return {
    overall: round(mean(tech.map((i) => i.report.overall))),
    rounds,
    topics: byTopic(interviews, isTechnical).sort((a, b) => b.samples - a.samples || a.label.localeCompare(b.label)),
  };
}

const COMMUNICATION_KEYS: RubricKey[] = ["clarity", "communication", "relevance", "completeness"];

/** How the student comes across, from every round: rubric scores per answer plus confidence per interview. */
export function communicationSkills(interviews: InterviewRecord[]): { overall: number | null; skills: Skill[] } {
  const all = scored(interviews);
  const skills: Skill[] = [];
  const add = (id: string, label: string, scores: number[]) => {
    if (scores.length) skills.push({ id, label, score: Math.round(mean(scores)!), samples: scores.length, change: trend(scores) });
  };
  for (const key of COMMUNICATION_KEYS) {
    add(key, RUBRIC_LABELS[key], all.flatMap((i) => i.answers.map((a) => a.rubric[key]).filter((x): x is number => x !== undefined)));
  }
  add("confidence", "Confidence", all.map((i) => i.report.confidence).filter((x): x is number => x !== null));
  return { overall: round(mean(skills.map((s) => s.score))), skills };
}

/** Average speaking pace and filler words over the last five interviews that were measured. */
export function speech(interviews: InterviewRecord[]): { pace: number | null; fillers: number | null } {
  const newest = [...interviews].sort((a, b) => b.at.getTime() - a.at.getTime());
  const average = (read: (i: InterviewRecord) => number | null) =>
    round(mean(newest.map(read).filter((x): x is number => x !== null).slice(0, RECENT)));
  return { pace: average((i) => i.speech.wordsPerMinute), fillers: average((i) => i.speech.fillerWords) };
}

export type Weakness = { id: string; kind: "topic" | "skill"; label: string; score: number; samples: number; round: string | null };
export const WEAK_BELOW = 65;

/** Topics and answer qualities scoring under 65, lowest first. */
export function weaknesses(interviews: InterviewRecord[], limit = 5): Weakness[] {
  const topics = topicScores(interviews).map((t) => ({ ...t, kind: "topic" as const, round: t.round ?? null }));
  const answers = scored(interviews).flatMap((i) => i.answers);
  const skills = (Object.keys(RUBRIC_LABELS) as RubricKey[]).flatMap((key) => {
    const scores = answers.map((a) => a.rubric[key]).filter((x): x is number => x !== undefined);
    return scores.length
      ? [{ id: key, kind: "skill" as const, label: RUBRIC_LABELS[key], score: Math.round(mean(scores)!), samples: scores.length, round: null }]
      : [];
  });
  return [...topics, ...skills]
    .filter((w) => w.score < WEAK_BELOW)
    .sort((a, b) => a.score - b.score || b.samples - a.samples)
    .slice(0, limit)
    .map(({ id, kind, label, score, samples, round: r }) => ({ id, kind, label, score, samples, round: r }));
}

export type Week = { start: string; score: number | null; interviews: number };

/** Average score and interviews done per calendar week, oldest first. A week with no score is a gap, not a zero. */
export function weekly(interviews: InterviewRecord[], today: string, count = 8): Week[] {
  const first = addDays(weekStart(today), -7 * (count - 1));
  return Array.from({ length: count }, (_, n) => {
    const start = addDays(first, n * 7);
    const inWeek = interviews.filter((i) => i.answersGiven > 0 && weekStart(i.day) === start);
    return { start, score: round(mean(scored(inWeek).map((i) => i.report.overall))), interviews: inWeek.length };
  });
}
