/**
 * Turns saved scores into a day-by-day plan. Pure and repeatable: the same history gives the same plan.
 *
 * Mock interviews fall every other day, spread over the target company's rounds by how much each would raise
 * its score. The day after one starts with its feedback. The rest of each day goes to focus topics: an
 * exercise, a question, then more questions 2 and 6 days later so the topic isn't forgotten.
 */
import { topicScores, weaknesses } from "@/lib/dashboard/metrics";
import { nextDifficulty, type BankQuestion } from "@/lib/dashboard/plan";
import type { InterviewRecord } from "@/lib/dashboard/types";
import { roundMinutes, type CompanyMode, type RoundType } from "@/lib/interview/modes";
import { drillFor, reviewFor } from "./drills";
import { companyReadiness, LOOPS } from "./readiness";

export const DAILY_MINUTES = [30, 45, 60] as const;
export const PLAN_LENGTHS = [7, 14, 21, 28] as const;
export const MAX_DAYS = 28;

export type TaskKind = "interview" | "drill" | "question" | "review";
export type PlannedTask = {
  /** 0 is the plan's first day. */
  day: number;
  position: number;
  kind: TaskKind;
  round: RoundType | null;
  topic: string | null;
  difficulty: number | null;
  minutes: number;
  task: string;
};

export type Focus = { topic: string; round: RoundType };

const DRILL_MIN = 10;
const REVIEW_MIN = 5;
const questionMinutes = (round: RoundType) => (round === "coding" ? 20 : round === "system_design" ? 15 : 5);
/** Days until the next question on a topic, after its first and second. */
const REVISIT = [2, 4];
/** Roughly what one topic takes, exercise and revisits included, once interviews have had their share. */
const MINUTES_PER_TOPIC = 70;

/** Weak topics first (those the company asks about before the rest), then untested ones from its most valuable rounds. */
export function focusTopics(interviews: InterviewRecord[], questions: BankQuestion[], company: CompanyMode, count: number): Focus[] {
  const roundOf = new Map(questions.map((q) => [q.topic, q.round as RoundType]));
  const inLoop = (round: RoundType) => LOOPS[company].some((l) => l.round === round);
  const weak = weaknesses(interviews, Infinity)
    .filter((w) => w.kind === "topic" && roundOf.has(w.id))
    .map((w): Focus => ({ topic: w.id, round: roundOf.get(w.id)! }))
    .sort((a, b) => Number(inLoop(b.round)) - Number(inLoop(a.round)));

  const tested = new Set(topicScores(interviews).map((t) => t.id));
  const asked = new Map<string, number>();
  for (const q of questions) if (q.companies.includes(company) && !tested.has(q.topic)) asked.set(q.topic, (asked.get(q.topic) ?? 0) + 1);
  // The most asked topic of each round, then the second of each, and so on.
  const byRound = [...companyReadiness(interviews, company).rounds]
    .sort((a, b) => b.weight * (100 - b.value) - a.weight * (100 - a.value))
    .map((r) =>
      [...asked]
        .filter(([t]) => roundOf.get(t) === r.round)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([topic]): Focus => ({ topic, round: r.round })),
    );
  const untested: Focus[] = [];
  for (let n = 0; byRound.some((r) => n < r.length); n++) for (const r of byRound) if (r[n]) untested.push(r[n]);
  return [...weak, ...untested].slice(0, count);
}

export function buildPlan(o: {
  interviews: InterviewRecord[];
  questions: BankQuestion[];
  company: CompanyMode;
  days: number;
  minutes: number;
  /** When rebuilding part way: the first day to fill, and the minutes already done on it. */
  from?: number;
  used?: number;
  /** Topics whose exercise is already done, so they go straight to questions. */
  learned?: Set<string>;
}): { focus: Focus[]; tasks: PlannedTask[] } {
  const from = o.from ?? 0;
  const left = o.days - from;
  const focus = focusTopics(o.interviews, o.questions, o.company, Math.min(12, Math.max(2, Math.round((left * o.minutes) / MINUTES_PER_TOPIC))));
  const skills = weaknesses(o.interviews, Infinity).filter((w) => w.kind === "skill").map((w) => w.id);
  const readiness = companyReadiness(o.interviews, o.company);

  const need = readiness.rounds.map((r) => ({ round: r.round, need: r.weight * Math.max(10, 100 - r.value), credit: 0 }));
  const totalNeed = need.reduce((s, r) => s + r.need, 0);
  /** Smooth weighted turns: rounds come up in proportion to need, without the same one in a row when avoidable. */
  const nextInterviewRound = (): RoundType => {
    for (const r of need) r.credit += r.need;
    const best = need.reduce((a, b) => (b.credit > a.credit ? b : a));
    best.credit -= totalNeed;
    return best.round;
  };

  const pools = new Map(
    focus.map((f) => {
      const level = nextDifficulty(o.interviews, f.round);
      const pool = o.questions
        .filter((q) => q.topic === f.topic)
        .sort(
          (a, b) =>
            Number(b.companies.includes(o.company)) - Number(a.companies.includes(o.company)) ||
            Math.abs(a.difficulty - level) - Math.abs(b.difficulty - level) ||
            a.id.localeCompare(b.id),
        );
      return [f.topic, { pool, asked: 0 }];
    }),
  );
  const started: Focus[] = [];
  const tested = new Set(topicScores(o.interviews).map((t) => t.id));
  const lastMock = new Map<string, number>();
  const waiting = [...focus];
  const due: { focus: Focus; day: number; step: number }[] = [];
  const tasks: PlannedTask[] = [];

  for (let day = from; day < o.days; day++) {
    let room = o.minutes - (day === from ? (o.used ?? 0) : 0);
    let position = 0;
    const today = new Set<string>();
    const add = (t: Omit<PlannedTask, "day" | "position">) => {
      tasks.push({ day, position: position++, ...t });
      room -= t.minutes;
    };
    const ask = (f: Focus, step: number) => {
      const p = pools.get(f.topic)!;
      const again = p.asked >= p.pool.length;
      const q = p.pool[p.asked++ % p.pool.length];
      add({
        kind: "question", round: f.round, topic: f.topic, difficulty: q.difficulty, minutes: questionMinutes(f.round),
        task: again ? `Once more, without notes: ${q.prompt}` : q.prompt,
      });
      today.add(f.topic);
      if (step < REVISIT.length) due.push({ focus: f, day: day + REVISIT[step], step: step + 1 });
    };

    const last = day === o.days - 1 && left >= 3;
    const n = day - from;
    if (last || n % 2 === 0) {
      const round = nextInterviewRound();
      if (roundMinutes(round) <= room) {
        // Aim at a topic they've been scored low on or have since worked on, the one that has waited longest.
        const topic = focus
          .filter((f) => f.round === round && (tested.has(f.topic) || started.includes(f)))
          .sort((a, b) => (lastMock.get(a.topic) ?? -1) - (lastMock.get(b.topic) ?? -1))[0]?.topic;
        if (topic) lastMock.set(topic, day);
        add({ kind: "interview", round, topic: topic ?? null, difficulty: nextDifficulty(o.interviews, round), minutes: roundMinutes(round), task: "" });
      }
    }
    if ((last || n % 2 === 1) && REVIEW_MIN <= room) {
      const skill = skills.length ? skills[Math.floor(n / 2) % skills.length] : undefined;
      add({ kind: "review", round: null, topic: skill ?? null, difficulty: null, minutes: REVIEW_MIN, task: reviewFor(skill) });
    }

    due.sort((a, b) => a.day - b.day);
    for (let i = 0; i < due.length; ) {
      const d = due[i];
      if (d.day <= day && !today.has(d.focus.topic) && questionMinutes(d.focus.round) <= room) {
        due.splice(i, 1);
        ask(d.focus, d.step);
      } else i++;
    }
    // Nothing new on the last day: it is for a mock interview and going over what's already known.
    for (let i = 0; i < waiting.length && !last; ) {
      const f = waiting[i];
      const learned = o.learned?.has(f.topic) ?? false;
      if ((learned ? questionMinutes(f.round) : DRILL_MIN) > room) break;
      waiting.splice(i, 1);
      started.push(f);
      today.add(f.topic);
      if (!learned) add({ kind: "drill", round: f.round, topic: f.topic, difficulty: null, minutes: DRILL_MIN, task: drillFor(f.topic, f.round) });
      if (questionMinutes(f.round) <= room) ask(f, 0);
      else due.push({ focus: f, day: day + 1, step: 0 });
    }
    // A day with nothing due still gets one question, so there is always something to keep the habit going.
    if (position === 0 && started.length && room >= 5) {
      const f = started[n % started.length];
      if (questionMinutes(f.round) <= room) ask(f, REVISIT.length);
    }
  }
  return { focus, tasks };
}

