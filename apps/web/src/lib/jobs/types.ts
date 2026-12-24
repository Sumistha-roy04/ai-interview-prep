import { strings } from "@/lib/report/types";

/** One thing a posting asks for, and what the resume shows for it (services/voice/app/jd.py). */
export type Requirement = {
  name: string;
  /** The posting's own words. */
  quote: string;
  importance: "must" | "nice";
  status: "shown" | "partial" | "missing";
  /** The resume's own words; empty when it shows nothing. */
  evidence: string;
  /** How to close the gap; empty when there isn't one. */
  advice: string;
};

export type JobMatch = { fit: number; requirements: Requirement[]; missing: string[] };

export const MIN_JD_CHARS = 200;
export const MAX_JD_CHARS = 20_000;
export const MAX_JOBS = 20;

const oneOf = <T extends string>(v: unknown, options: readonly T[]): v is T => options.includes(v as T);

/** Reads requirements back from the database or the voice service, skipping anything malformed. */
export function parseRequirements(v: unknown): Requirement[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((r): Requirement[] => {
    if (!r || typeof r !== "object") return [];
    const { name, quote, importance, status, evidence, advice } = r as Record<string, unknown>;
    if (typeof name !== "string" || !name || typeof quote !== "string") return [];
    if (!oneOf(importance, ["must", "nice"]) || !oneOf(status, ["shown", "partial", "missing"])) return [];
    return [{ name, quote, importance, status, evidence: strings([evidence])[0] ?? "", advice: strings([advice])[0] ?? "" }];
  });
}

/** "You show 3 of the 5 must-haves" */
export function mustHaveLine(requirements: Requirement[]): string {
  const must = requirements.filter((r) => r.importance === "must");
  if (!must.length) return "The posting lists no hard requirements.";
  const shown = must.filter((r) => r.status === "shown").length;
  if (must.length === 1) return shown ? "You show the one must-have." : "You don't show the one must-have yet.";
  return `You show ${shown === must.length ? "all" : `${shown} of the`} ${must.length} must-haves.`;
}

export const jobName = (job: { title: string | null; company: string | null }): string =>
  [job.title, job.company].filter(Boolean).join(" at ") || "Untitled job";
