import { score } from "@/lib/report/types";
import { checkLine } from "./lines";
import type { ResumeProfile } from "./types";

/** One bullet point as judged by the voice service (services/voice/app/resume_review.py). */
export type ReviewedLine = {
  section: "experience" | "projects" | "achievements";
  about: string;
  text: string;
  /** 1 (names a duty) to 5 (a measured result); null when the model skipped it. */
  impact: number | null;
  why: string;
  /** Empty when the line is good, or when no truthful rewrite came back. */
  rewrite: string;
};
export type ReviewFix = { section: string; fix: string };

export const CRITERIA = [
  { key: "impact", label: "Impact", weight: 35, about: "Lines say what came of your work, not only what the task was" },
  { key: "numbers", label: "Numbers", weight: 20, about: "About half your lines have a figure behind them" },
  { key: "keywords", label: "Skills backed up", weight: 20, about: "Skills you list also show up in a project or job" },
  { key: "verbs", label: "Strong openings", weight: 15, about: "Lines start with an action, such as Built or Reduced" },
  { key: "length", label: "Line length", weight: 10, about: "Lines are 8 to 30 words" },
] as const;
export type CriterionKey = (typeof CRITERIA)[number]["key"];
export type Criteria = Record<CriterionKey, number | null>;
export type SectionScore = { section: ReviewedLine["section"]; score: number };
export type ResumeScore = { overall: number; criteria: Criteria; sections: SectionScore[] };
export type ResumeReviewView = ResumeScore & { fixes: ReviewFix[]; lines: ReviewedLine[] };

export const SECTION_LABEL: Record<string, string> = {
  experience: "Experience",
  projects: "Projects",
  achievements: "Achievements",
  skills: "Skills",
  education: "Education",
  overall: "Whole resume",
};

/** Share of lines with a figure that earns full marks. Not every line has an honest number in it. */
const NUMBERS_TARGET = 0.5;

const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : null);

function lineCriteria(lines: ReviewedLine[]): Omit<Criteria, "keywords"> {
  const checks = lines.map((l) => checkLine(l.text));
  const judged = lines.flatMap((l) => l.impact ?? []);
  const numbers = pct(checks.filter((c) => c.number).length, checks.length);
  return {
    impact: judged.length ? Math.round(judged.reduce((n, i) => n + (i - 1) * 25, 0) / judged.length) : null,
    numbers: numbers === null ? null : Math.min(100, Math.round(numbers / NUMBERS_TARGET)),
    verbs: pct(checks.filter((c) => c.verb === "strong").length, checks.length),
    length: pct(checks.filter((c) => c.length === "good").length, checks.length),
  };
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#]/g, "");

/** Listed skills that no project, job or achievement mentions. */
export function unusedSkills(p: ResumeProfile): string[] {
  const used = [
    ...p.projects.flatMap((x) => [x.name, ...x.tech, ...x.points]),
    ...p.experience.flatMap((x) => [x.role, ...x.points]),
    ...p.achievements,
  ].join("\n");
  const words = new Set(used.toLowerCase().match(/[a-z0-9+#]+/g));
  const all = squash(used);
  return p.skills.flatMap((s) => s.items).filter((i) => {
    const key = squash(i);
    // Short names (Go, C, R) need a whole word, or "Google" would count as Go.
    return key.length > 3 ? !all.includes(key) : !words.has(i.toLowerCase());
  });
}

function weigh(criteria: Partial<Criteria>): number {
  const parts = CRITERIA.flatMap(({ key, weight }) => {
    const value = criteria[key];
    return typeof value === "number" ? [{ value, weight }] : [];
  });
  const total = parts.reduce((n, p) => n + p.weight, 0);
  return total ? Math.round(parts.reduce((n, p) => n + p.value * p.weight, 0) / total) : 0;
}

/** The model only rates each line's impact. Everything else, and the totals, are worked out here. */
export function scoreResume(profile: ResumeProfile, lines: ReviewedLine[]): ResumeScore {
  const skills = profile.skills.flatMap((s) => s.items);
  const criteria: Criteria = {
    ...lineCriteria(lines),
    keywords: skills.length ? Math.round(((skills.length - unusedSkills(profile).length) / skills.length) * 100) : 0,
  };
  const sections = (["experience", "projects", "achievements"] as const).flatMap((section) => {
    const own = lines.filter((l) => l.section === section);
    return own.length ? [{ section, score: weigh(lineCriteria(own)) }] : [];
  });
  return { overall: weigh(criteria), criteria, sections };
}

type Raw = Record<string, unknown>;
const objects = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x): x is Raw => typeof x === "object" && x !== null) : []);
const text = (v: unknown) => (typeof v === "string" ? v : "");

export function parseLines(v: unknown): ReviewedLine[] {
  return objects(v).flatMap((l): ReviewedLine[] => {
    const section = l.section;
    if ((section !== "experience" && section !== "projects" && section !== "achievements") || !text(l.text)) return [];
    const impact = typeof l.impact === "number" && l.impact >= 1 && l.impact <= 5 ? Math.round(l.impact) : null;
    return [{ section, about: text(l.about), text: text(l.text), impact, why: text(l.why), rewrite: text(l.rewrite) }];
  });
}

export const parseFixes = (v: unknown): ReviewFix[] =>
  objects(v).flatMap((f) => (text(f.fix) ? [{ section: text(f.section), fix: text(f.fix) }] : []));

/** Reads a stored review back (the resume_reviews row). */
export function parseReview(row: { overallScore: number; sectionScores: unknown; suggestions: unknown; rewrittenBullets: unknown }): ResumeReviewView {
  const stored = (row.sectionScores ?? {}) as { criteria?: Raw; sections?: unknown };
  return {
    overall: row.overallScore,
    criteria: Object.fromEntries(CRITERIA.map(({ key }) => [key, score(stored.criteria?.[key])])) as Criteria,
    sections: objects(stored.sections).flatMap((s) => {
      const value = score(s.score);
      const section = s.section;
      return value !== null && (section === "experience" || section === "projects" || section === "achievements") ? [{ section, score: value }] : [];
    }),
    fixes: parseFixes(row.suggestions),
    lines: parseLines(row.rewrittenBullets),
  };
}

/** Lines compare equal whatever their spacing, case or punctuation. */
export const lineKey = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
