/** Company modes and rounds, mirrored from services/voice/app/question_bank.py and personas.py. */
export const COMPANY_MODES = [
  { id: "google", label: "Google", interviewer: "Maya", blurb: "Structured, curious, probes ambiguity and Googleyness" },
  { id: "microsoft", label: "Microsoft", interviewer: "Sarah", blurb: "Collaborative, looks for a growth mindset" },
  { id: "amazon", label: "Amazon", interviewer: "Nicole", blurb: "Bar raiser, every question maps to a Leadership Principle" },
  { id: "startup", label: "Startup", interviewer: "Jess", blurb: "Direct, cares about ownership and speed" },
  { id: "general", label: "General", interviewer: "Maya", blurb: "A balanced interview for any company" },
] as const;

export const ROUNDS = [
  { id: "behavioral", label: "Behavioral", blurb: "3 real-situation questions with follow-ups" },
  { id: "technical", label: "Technical (CS fundamentals)", blurb: "4 questions on OOP, DBMS, OS, networks and your projects" },
  { id: "coding", label: "Coding (live editor)", blurb: "1 problem in depth: explain your approach, then write and run the code" },
  { id: "system_design", label: "System design", blurb: "1 design problem in depth, drawn on a shared whiteboard" },
  { id: "hr", label: "HR", blurb: "4 questions on you, your motivation and fit" },
  { id: "managerial", label: "Managerial", blurb: "3 situations that test judgement and ownership" },
] as const;

/** Rounds that test technical skill, as opposed to communication, judgement and fit. */
export const TECHNICAL_ROUNDS: readonly RoundType[] = ["technical", "coding", "system_design"];

/** Mirrors QUICK_ROUNDS in services/voice/app/question_bank.py: a quick interview has no time to build anything. */
export const canBeQuick = (round: RoundType): boolean => ["behavioral", "technical", "hr", "managerial"].includes(round);

/** Mirrors the *_minutes settings in services/voice/app/config.py. */
export const roundMinutes = (round: RoundType, quick = false): number =>
  round === "coding" || round === "system_design" ? 25 : quick && canBeQuick(round) ? 5 : 10;

export type CompanyMode = (typeof COMPANY_MODES)[number]["id"];
/** A resume interview isn't in ROUNDS: it needs questions from an uploaded resume, so it starts from /resume. */
export const RESUME_ROUND = { id: "resume", label: "Resume", blurb: "Your own projects, experience and skills" } as const;
export type RoundType = (typeof ROUNDS)[number]["id"] | typeof RESUME_ROUND.id;

/** Mirrors PERSONAS in services/voice/app/stress.py. */
export const PERSONAS = [
  { id: "normal", label: "Standard" },
  { id: "stress", label: "Stress" },
] as const;
export type InterviewerPersona = (typeof PERSONAS)[number]["id"];

/** Mirrors LANGUAGES in services/voice/app/hindi.py. */
export const LANGUAGES = [
  { id: "en", label: "English" },
  { id: "hi", label: "हिन्दी" },
] as const;
export type InterviewLanguage = (typeof LANGUAGES)[number]["id"];

export type InterviewConfig = {
  company: CompanyMode;
  round: RoundType;
  difficulty: number;
  /** "stress": the interviewer interrupts more, doubts answers and pushes back. */
  persona: InterviewerPersona;
  /** What the interviewer speaks. In Hindi, technical words stay in English. */
  language: InterviewLanguage;
  /** A question bank topic to include, such as "graphs". Not saved with the interview. */
  topic?: string;
  /** Five minutes and two questions, for a first try. Not saved with the interview. */
  quick?: boolean;
  /** Set when the questions come from an uploaded resume instead of the question bank. */
  resume?: { id: string; fileName: string; questionIds: string[]; /** The job they were written for. */ job?: string };
};
export const DEFAULT_CONFIG: InterviewConfig = { company: "google", round: "behavioral", difficulty: 3, persona: "normal", language: "en" };

export function isCompanyMode(v: unknown): v is CompanyMode {
  return COMPANY_MODES.some((c) => c.id === v);
}
/** Rounds planned from the question bank; not "resume". */
export function isRoundType(v: unknown): v is RoundType {
  return ROUNDS.some((r) => r.id === v);
}
export function isPersona(v: unknown): v is InterviewerPersona {
  return PERSONAS.some((p) => p.id === v);
}
export function isLanguage(v: unknown): v is InterviewLanguage {
  return LANGUAGES.some((l) => l.id === v);
}
export function roundLabel(round: RoundType): string {
  return [...ROUNDS, RESUME_ROUND].find((r) => r.id === round)?.label ?? round;
}

const TOPIC = /^[a-z][a-z0-9_]{1,39}$/;

/** Setup choices from a link like /interview/room?round=coding&company=google&difficulty=3; bad values are ignored. */
export function configFromSearchParams(params: URLSearchParams, base: InterviewConfig = DEFAULT_CONFIG): InterviewConfig {
  const company = params.get("company");
  const round = params.get("round");
  const difficulty = Number(params.get("difficulty"));
  const persona = params.get("persona");
  const language = params.get("language");
  const topic = params.get("topic");
  const chosen = isRoundType(round) ? round : base.round;
  return {
    company: isCompanyMode(company) ? company : base.company,
    round: chosen,
    difficulty: Number.isInteger(difficulty) && difficulty >= 1 && difficulty <= 5 ? difficulty : base.difficulty,
    persona: isPersona(persona) ? persona : base.persona,
    language: isLanguage(language) ? language : base.language,
    ...(topic && isRoundType(round) && TOPIC.test(topic) ? { topic } : {}),
    ...(params.get("quick") === "1" && canBeQuick(chosen) ? { quick: true } : {}),
  };
}

export function parseConfig(v: unknown): InterviewConfig | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const difficulty = o.difficulty === undefined ? 3 : o.difficulty;
  const persona = o.persona === undefined ? "normal" : o.persona;
  const language = o.language === undefined ? "en" : o.language;
  if (!isCompanyMode(o.company) || !isPersona(persona) || !isLanguage(language)) return null;
  if (typeof difficulty !== "number" || !Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) return null;
  if (o.round === RESUME_ROUND.id) {
    const resumeId = (o.resume as { id?: unknown } | undefined)?.id;
    if (typeof resumeId !== "string" || !resumeId) return null;
    return { company: o.company, round: o.round, difficulty, persona, language, resume: { id: resumeId, fileName: "", questionIds: [] } };
  }
  if (!isRoundType(o.round)) return null;
  return { company: o.company, round: o.round, difficulty, persona, language };
}

export function interviewerFor(company: CompanyMode): string {
  return COMPANY_MODES.find((c) => c.id === company)?.interviewer ?? "Maya";
}
