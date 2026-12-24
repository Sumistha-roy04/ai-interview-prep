/** How ready the student is for each company's interviews. Pure: no clock, database or model. */
import { roundLabel } from "@/lib/dashboard/labels";
import { scored } from "@/lib/dashboard/metrics";
import { nextDifficulty } from "@/lib/dashboard/plan";
import type { InterviewRecord } from "@/lib/dashboard/types";
import { COMPANY_MODES, type CompanyMode, type RoundType } from "@/lib/interview/modes";

/**
 * How much each round counts towards a company's score. These are our own estimate of an entry-level
 * loop, not figures the companies publish, and the page says so.
 */
export const LOOPS: Record<CompanyMode, { round: RoundType; weight: number }[]> = {
  google: [
    { round: "coding", weight: 0.5 },
    { round: "behavioral", weight: 0.2 },
    { round: "technical", weight: 0.15 },
    { round: "system_design", weight: 0.15 },
  ],
  microsoft: [
    { round: "coding", weight: 0.4 },
    { round: "technical", weight: 0.25 },
    { round: "behavioral", weight: 0.2 },
    { round: "system_design", weight: 0.15 },
  ],
  amazon: [
    { round: "coding", weight: 0.4 },
    { round: "behavioral", weight: 0.4 },
    { round: "system_design", weight: 0.2 },
  ],
  startup: [
    { round: "coding", weight: 0.35 },
    { round: "technical", weight: 0.25 },
    { round: "system_design", weight: 0.2 },
    { round: "behavioral", weight: 0.2 },
  ],
  general: [
    { round: "coding", weight: 0.3 },
    { round: "technical", weight: 0.25 },
    { round: "behavioral", weight: 0.2 },
    { round: "hr", weight: 0.15 },
    { round: "system_design", weight: 0.1 },
  ],
};

/** The companies worth comparing; "general" is only a fallback. */
export const TARGETS = ["google", "microsoft", "amazon", "startup"] as const satisfies readonly CompanyMode[];

export type RoundReadiness = {
  round: RoundType;
  label: string;
  weight: number;
  /** 0 until the round has been scored: an untested round is not a ready one. */
  value: number;
  interviews: number;
  /** How many of those were in this company's own mode. */
  inMode: number;
};

export type CompanyReadiness = {
  company: CompanyMode;
  label: string;
  score: number | null;
  rounds: RoundReadiness[];
  /** The round where practice would raise the score most. */
  next: { round: RoundType; difficulty: number };
};

const RECENT_PER_ROUND = 5;
const RECENCY_DECAY = 0.8;
const OTHER_COMPANY = 0.5;
/** A good score on warm-up questions says less about a real interview. */
const LEVEL: Record<number, number> = { 1: 0.7, 2: 0.85 };

export function companyReadiness(interviews: InterviewRecord[], company: CompanyMode): CompanyReadiness {
  const all = scored(interviews);
  const rounds = LOOPS[company].map(({ round, weight }): RoundReadiness => {
    const recent = all.filter((i) => i.round === round).slice(0, RECENT_PER_ROUND);
    let sum = 0;
    let weights = 0;
    recent.forEach((i, n) => {
      const w = RECENCY_DECAY ** n * (i.company === company ? 1 : OTHER_COMPANY);
      sum += i.report.overall * (LEVEL[i.difficulty] ?? 1) * w;
      weights += w;
    });
    return {
      round,
      label: roundLabel(round),
      weight,
      value: weights ? Math.round(sum / weights) : 0,
      interviews: recent.length,
      inMode: recent.filter((i) => i.company === company).length,
    };
  });
  const gain = (r: RoundReadiness) => r.weight * (100 - r.value);
  const next = rounds.reduce((best, r) => (gain(r) > gain(best) ? r : best)).round;
  return {
    company,
    label: COMPANY_MODES.find((c) => c.id === company)!.label,
    score: rounds.some((r) => r.interviews) ? Math.round(rounds.reduce((s, r) => s + r.weight * r.value, 0)) : null,
    rounds,
    next: { round: next, difficulty: nextDifficulty(interviews, next) },
  };
}
