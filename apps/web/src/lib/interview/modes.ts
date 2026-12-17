/** Company modes and rounds, mirrored from services/voice/app/question_bank.py and personas.py. */
export const COMPANY_MODES = [
  { id: "google", label: "Google", interviewer: "Maya", blurb: "Structured, curious, probes ambiguity and Googleyness" },
  { id: "microsoft", label: "Microsoft", interviewer: "Sarah", blurb: "Collaborative, looks for a growth mindset" },
  { id: "amazon", label: "Amazon", interviewer: "Nicole", blurb: "Bar raiser, every question maps to a Leadership Principle" },
  { id: "startup", label: "Startup", interviewer: "Jess", blurb: "Direct, cares about ownership and speed" },
  { id: "general", label: "General", interviewer: "Maya", blurb: "A balanced interview for any company" },
] as const;

export const ROUNDS = [
  { id: "behavioral", label: "Behavioral", blurb: "3 questions with follow-ups" },
  { id: "coding", label: "Coding (talk-through)", blurb: "2 problems, explain your approach out loud" },
  { id: "system_design", label: "System design", blurb: "1 design problem, in depth" },
] as const;

export type CompanyMode = (typeof COMPANY_MODES)[number]["id"];
export type RoundType = (typeof ROUNDS)[number]["id"];

export type InterviewConfig = { company: CompanyMode; round: RoundType; difficulty: number };
export const DEFAULT_CONFIG: InterviewConfig = { company: "google", round: "behavioral", difficulty: 3 };

export function isCompanyMode(v: unknown): v is CompanyMode {
  return COMPANY_MODES.some((c) => c.id === v);
}
export function isRoundType(v: unknown): v is RoundType {
  return ROUNDS.some((r) => r.id === v);
}

export function parseConfig(v: unknown): InterviewConfig | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const difficulty = o.difficulty === undefined ? 3 : o.difficulty;
  if (!isCompanyMode(o.company) || !isRoundType(o.round)) return null;
  if (typeof difficulty !== "number" || !Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) return null;
  return { company: o.company, round: o.round, difficulty };
}

export function interviewerFor(company: CompanyMode): string {
  return COMPANY_MODES.find((c) => c.id === company)?.interviewer ?? "Maya";
}
