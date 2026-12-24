import { roundLabel, type CompanyMode, type InterviewerPersona, type RoundType } from "@/lib/interview/modes";

/** Everything a public report card shows. Answers, transcript, advice and email never leave the private report. */
export type ShareCard = {
  name: string | null;
  company: CompanyMode;
  round: RoundType;
  persona: InterviewerPersona;
  difficulty: number;
  date: Date;
  overall: number;
  parts: { label: string; value: number }[];
  strengths: string[];
};

/** What the owner chose, for the share panel. */
export type ShareState = { path: string | null; name: string; strengths: boolean };

export const DIFFICULTY_LABEL = ["Warm-up", "Easy", "Medium", "Hard", "Very hard"];

export const SLUG = /^[A-Za-z0-9_-]{16,40}$/;

/** "System design interview", "HR interview", "Coding stress interview" */
export const cardTitle = (c: Pick<ShareCard, "round" | "persona">) =>
  `${roundLabel(c.round).replace(/ \(.*\)$/, "")} ${c.persona === "stress" ? "stress interview" : "interview"}`;

/** Says whose style it was, without looking like that company gave the interview. */
export const cardStyle = (company: CompanyMode) =>
  ({ google: "Google style", microsoft: "Microsoft style", amazon: "Amazon style", startup: "Startup style", general: "General style" })[company];

export const cardDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** A name someone typed for a public page: one line, letters and simple punctuation, no links. */
export function cleanShareName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  return v.replace(/[^\p{L}\p{M}\p{N} .'’-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 60).toWellFormed() || null;
}

export const linkedInUrl = (url: string) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;
