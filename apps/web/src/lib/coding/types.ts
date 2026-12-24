/** Languages of the live editor, mirrored from services/voice/app/coding.py. */
export const LANGUAGES = [
  { id: "python", label: "Python" },
  { id: "javascript", label: "JavaScript" },
  { id: "java", label: "Java" },
  { id: "cpp", label: "C++" },
] as const;
export type CodeLanguage = (typeof LANGUAGES)[number]["id"];
export const isCodeLanguage = (v: unknown): v is CodeLanguage => LANGUAGES.some((l) => l.id === v);
export const languageLabel = (id: string): string => LANGUAGES.find((l) => l.id === id)?.label ?? id;

/** The voice service cuts code off here too. */
export const MAX_CODE_CHARS = 8000;

export type CodingProblem = {
  question_id: string;
  prompt: string;
  samples: { input: string; expected: string }[];
  hidden_tests: number;
  starters: Record<CodeLanguage, string>;
  /** Rungs on the hint ladder. */
  hints: number;
  can_run: boolean;
};

export type TestResult = {
  passed: boolean;
  sample: boolean;
  /** The rest is only sent for sample tests; a hidden one may carry an error. */
  input?: string;
  expected?: string;
  got?: string;
  error?: string;
  printed?: string;
};

export type RunResult =
  | { status: "finished" | "timeout" | "compile_error" | "crashed"; passed: number; total: number; tests: TestResult[]; message: string }
  /** The runner couldn't be used; it says nothing about the code. */
  | { status: "unavailable"; message: string };

/** The editor at one moment. Saved with the transcript turn it belongs to (turns.code_snapshot). */
export type CodeSnapshot = {
  language: CodeLanguage;
  code: string;
  /** Set when the turn is something that happened in the editor, not something the candidate said. */
  event?: "run" | "final";
  tests?: { passed: number; total: number };
  /** On an interviewer turn that gave a hint. */
  hint?: { level: number; total: number };
};

type Raw = Record<string, unknown>;
const isCount = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** Validates a snapshot from the browser or the database. Null if it's malformed. */
export function parseSnapshot(v: unknown): CodeSnapshot | null {
  if (!v || typeof v !== "object") return null;
  const { language, code, event, tests, hint } = v as Raw;
  if (!isCodeLanguage(language) || typeof code !== "string" || code.length > MAX_CODE_CHARS) return null;
  if (event !== undefined && event !== "run" && event !== "final") return null;
  const out: CodeSnapshot = { language, code, ...(event ? { event } : {}) };
  if (tests !== undefined) {
    const { passed, total } = (tests ?? {}) as Raw;
    if (!isCount(total, 1, 100) || !isCount(passed, 0, total)) return null;
    out.tests = { passed, total };
  }
  if (hint !== undefined) {
    const { level, total } = (hint ?? {}) as Raw;
    if (!isCount(total, 1, 10) || !isCount(level, 1, total)) return null;
    out.hint = { level, total };
  }
  return out;
}

/** How a run reads in the transcript. */
export function runLine(r: Exclude<RunResult, { status: "unavailable" }>): string {
  if (r.status === "compile_error") return "Ran the code: it didn't compile.";
  const tests = `${r.passed} of ${r.total} tests passed`;
  if (r.status === "timeout") return `Ran the code: it ran out of time, ${tests}.`;
  return `Ran the code: ${tests}.`;
}
