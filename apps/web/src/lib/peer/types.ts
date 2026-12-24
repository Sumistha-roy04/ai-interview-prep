import type { CompanyMode, InterviewLanguage, RoundType } from "@/lib/interview/modes";

export type PeerRole = "interviewer" | "candidate";
export const isPeerRole = (v: unknown): v is PeerRole => v === "interviewer" || v === "candidate";
export const otherRole = (r: PeerRole): PeerRole => (r === "interviewer" ? "candidate" : "interviewer");

export type PeerConfig = { company: CompanyMode; round: RoundType; difficulty: number; language: InterviewLanguage };

export const MAX_NAME = 60;
export const MAX_COMMENT = 2000;
export const MAX_PRIVATE_NOTES = 10_000;

/** Invite codes: three groups of four, without letters and digits that look alike. */
export const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const isPeerCode = (v: string) => /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/.test(v);

/** What the interviewer rates, from 1 to 4: an even number, so nobody can sit in the middle. */
export const PEER_CRITERIA = [
  { key: "answers", label: "Quality of the answers" },
  { key: "depth", label: "Depth and real examples" },
  { key: "structure", label: "Structure" },
  { key: "communication", label: "Communication" },
] as const;
export type PeerCriterion = (typeof PEER_CRITERIA)[number]["key"];
export const RATINGS = [
  { value: 1, label: "Weak" },
  { value: 2, label: "Mixed" },
  { value: 3, label: "Good" },
  { value: 4, label: "Excellent" },
] as const;
export const VERDICTS = [
  { value: "strong_no", label: "Strong no" },
  { value: "no", label: "No" },
  { value: "yes", label: "Yes" },
  { value: "strong_yes", label: "Strong yes" },
] as const;
export type Verdict = (typeof VERDICTS)[number]["value"];

export type Scorecard = {
  ratings: Record<PeerCriterion, number>;
  verdict: Verdict;
  wentWell: string;
  workOn: string;
};

export type NotePoint = { kind: "said" | "strong" | "unclear"; text: string; quote: string };
/** What the model noted about one question, each point with the candidate's own words. */
export type PeerNote = { question: string; atMs: number; points: NotePoint[]; followUp: string };

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);

/** Validates a scorecard from the browser or the database. Null unless every part is filled in properly. */
export function parseScorecard(v: unknown): Scorecard | null {
  if (!isObject(v) || !isObject(v.ratings)) return null;
  const ratings = {} as Record<PeerCriterion, number>;
  for (const { key } of PEER_CRITERIA) {
    const r = v.ratings[key];
    if (!RATINGS.some((o) => o.value === r)) return null;
    ratings[key] = r as number;
  }
  const verdict = VERDICTS.find((o) => o.value === v.verdict)?.value;
  const { wentWell, workOn } = v;
  if (!verdict || typeof wentWell !== "string" || typeof workOn !== "string") return null;
  if (wentWell.length > MAX_COMMENT || workOn.length > MAX_COMMENT) return null;
  return { ratings, verdict, wentWell: wentWell.trim(), workOn: workOn.trim() };
}

/** Accepts the voice service's snake_case and our own stored camelCase. */
export function parseNote(v: unknown): PeerNote | null {
  if (!isObject(v) || !Array.isArray(v.points)) return null;
  const points = v.points.filter(isObject).flatMap((p): NotePoint[] =>
    typeof p.text === "string" && typeof p.quote === "string" && (p.kind === "said" || p.kind === "strong" || p.kind === "unclear")
      ? [{ kind: p.kind, text: p.text, quote: p.quote }]
      : [],
  );
  const at = v.atMs ?? v.at_ms;
  const followUp = v.followUp ?? v.follow_up;
  return points.length
    ? {
        question: typeof v.question === "string" ? v.question : "",
        atMs: typeof at === "number" ? at : 0,
        points,
        followUp: typeof followUp === "string" ? followUp : "",
      }
    : null;
}
export const parseNotes = (v: unknown): PeerNote[] => (Array.isArray(v) ? v.flatMap((n) => parseNote(n) ?? []) : []);

export type InterviewerStats = {
  /** Share of all the words, 0 to 100. */
  talkPct: number;
  questions: number;
  longestTurnWords: number;
};

/** How the interviewer did, counted from the transcript. Null if there's too little of it. */
export function interviewerStats(turns: { speaker: "ai" | "user"; text: string }[]): InterviewerStats | null {
  const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
  const mine = turns.filter((t) => t.speaker === "ai");
  const asked = mine.reduce((n, t) => n + words(t.text), 0);
  const total = turns.reduce((n, t) => n + words(t.text), 0);
  if (total < 50 || !mine.length) return null;
  return {
    talkPct: Math.round((asked / total) * 100),
    questions: mine.reduce((n, t) => n + (t.text.match(/\?/g)?.length ?? 0), 0),
    longestTurnWords: Math.max(...mine.map((t) => words(t.text))),
  };
}
