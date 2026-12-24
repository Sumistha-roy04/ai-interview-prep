import type { LocalLanguage } from "@/lib/coding/browser-runner";
import type { TurnSpeech } from "./delivery";
import type { CodingProblem, RunResult } from "@/lib/coding/types";

/** Messages the voice service sends over /session (see services/voice/app/session.py). */
export type SpeechMessage = {
  type: "speech";
  seq: number;
  text: string;
  audio_b64: string;
  words: string[];
  wtimes: number[];
  wdurations: number[];
  /** True when the interviewer is cutting in while the candidate is still talking. */
  interjection?: boolean;
  /** Bank id of the main question this belongs to; null in the warm-up and the candidate's questions. */
  question_id?: string | null;
};

export type TurnMetrics = {
  type: "metrics";
  turn: number;
  eot_ms: number | null;
  llm_first_token_ms: number | null;
  first_sentence_ms: number | null;
  tts_first_audio_ms: number | null;
  total_ms: number | null;
  sentences: number;
  interrupted: boolean;
  truncated?: boolean;
  interjection?: boolean;
};

export type QuestionRating = { question_id: string; rating: number; difficulty: number | null };

export type ServerMessage =
  | { type: "ready"; live: boolean; reason?: string; interviewer?: string; questions?: string[]; minutes?: number }
  | SpeechMessage
  | { type: "reply_done"; turn: number }
  | { type: "user_start" }
  | { type: "transcript"; final: boolean; text: string }
  /** `cut_in`: the turn ended because the interviewer interrupted, not because the candidate finished. */
  /** `hold`: they were thinking aloud while typing, so no reply is coming yet. */
  | { type: "turn_end"; turn: number; text: string; cut_in?: boolean; hold?: boolean; question_id?: string | null; speech?: TurnSpeech | null }
  /** Coding rounds: the problem for the editor, a finished run, and a rung of the hint ladder used. */
  | ({ type: "problem" } & CodingProblem)
  | ({ type: "run_result" } & RunResult)
  /** Please run this test program in the browser and send back what it printed. */
  | { type: "run_local"; id: number; language: LocalLanguage; source: string }
  | { type: "hint"; level: number; total: number }
  /** System design rounds: the question for the whiteboard, a request for a picture of it, and how it was read. */
  | { type: "board"; question_id: string; prompt: string }
  | { type: "board_picture"; id: number }
  | { type: "board_seen"; text: string }
  | { type: "interrupt" }
  | TurnMetrics
  /** `ratings`: the interviewer's private 1-5 rating of each main question, for the report. */
  | { type: "end"; filler_count: number; ratings?: QuestionRating[] }
  | { type: "error"; message: string };

export function sessionUrl(httpBase: string, config?: { company: string; round: string; difficulty: number; persona: string; language?: string; topic?: string; quick?: boolean }, planId?: string): string {
  const u = new URL("/session", httpBase);
  if (planId) {
    // The plan already holds the company, round, difficulty and questions.
    u.searchParams.set("plan", planId);
  } else if (config) {
    u.searchParams.set("company", config.company);
    u.searchParams.set("round", config.round);
    u.searchParams.set("difficulty", String(config.difficulty));
    if (config.topic) u.searchParams.set("topic", config.topic);
    if (config.quick) u.searchParams.set("quick", "1");
  }
  if (config) u.searchParams.set("persona", config.persona);
  if (config?.language) u.searchParams.set("language", config.language);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  return u.toString();
}

export function parseServerMessage(raw: unknown): ServerMessage | null {
  if (typeof raw !== "string") return null;
  try {
    const msg = JSON.parse(raw);
    return msg && typeof msg.type === "string" ? (msg as ServerMessage) : null;
  } catch {
    return null;
  }
}

/** Median of the "you stopped talking -> Maya starts talking" latency, ignoring interrupted turns and cut-ins. */
export function medianLatencyMs(metrics: TurnMetrics[]): number | null {
  const v = metrics
    .filter((m) => !m.interrupted && !m.interjection)
    .map((m) => m.total_ms ?? m.tts_first_audio_ms)
    .filter((x): x is number => typeof x === "number")
    .sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : Math.round((v[mid - 1] + v[mid]) / 2);
}
