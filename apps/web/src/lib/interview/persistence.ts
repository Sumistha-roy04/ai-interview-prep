import { createHmac, timingSafeEqual } from "node:crypto";
import { parseBoard, type BoardSnapshot } from "@/lib/board/types";
import { parseSnapshot, type CodeSnapshot } from "@/lib/coding/types";

/**
 * Saving interviews. A browser that creates a session gets a token = HMAC(secret, sessionId) and must
 * send it with every write, so nobody can append to someone else's session by guessing its id.
 * Saving is off (and the room works without it) until DATABASE_URL and INTERVIEW_TOKEN_SECRET are set.
 */
export function savingEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.DATABASE_URL && (env.INTERVIEW_TOKEN_SECRET?.length ?? 0) >= 32);
}

export function sessionToken(sessionId: string, secret: string): string {
  return createHmac("sha256", secret).update(`interview-session:${sessionId}`).digest("base64url");
}

export function verifySessionToken(sessionId: string, token: unknown, secret: string): boolean {
  if (typeof token !== "string") return false;
  const expected = Buffer.from(sessionToken(sessionId, secret));
  const got = Buffer.from(token);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** `questionBankId`: the bank id (like "co-trees-2") of the main question the turn belongs to, if any. */
export type TurnInput = {
  seq: number;
  speaker: "ai" | "user";
  text: string;
  startMs: number;
  endMs: number;
  questionBankId?: string;
  /** Coding rounds: the editor when this turn happened. */
  code?: CodeSnapshot;
  /** System design rounds: the whiteboard when this turn happened. */
  board?: BoardSnapshot;
};

/** Question bank ids: a two-letter round prefix, then the topic and a number (see questions.json). */
export const BANK_ID = /^[a-z]{2}-[a-z0-9-]{1,60}$/;

export const MAX_TURNS_PER_REQUEST = 20;
export const MAX_SEQ = 500;
export const MAX_TURN_CHARS = 4000;
const MAX_MS = 2 * 60 * 60 * 1000;

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** Validates a batch of turns from the browser. Returns null if anything is malformed. */
export function parseTurns(body: unknown): TurnInput[] | null {
  const turns = (body as { turns?: unknown } | null)?.turns;
  if (!Array.isArray(turns) || turns.length === 0 || turns.length > MAX_TURNS_PER_REQUEST) return null;
  const out: TurnInput[] = [];
  for (const t of turns) {
    if (!t || typeof t !== "object") return null;
    const { seq, speaker, text, startMs, endMs, questionBankId, code, board } = t as Record<string, unknown>;
    if (!isInt(seq, 1, MAX_SEQ) || (speaker !== "ai" && speaker !== "user")) return null;
    if (typeof text !== "string" || !text.trim() || text.length > MAX_TURN_CHARS) return null;
    if (!isInt(startMs, 0, MAX_MS) || !isInt(endMs, 0, MAX_MS) || endMs < startMs) return null;
    if (questionBankId !== undefined && questionBankId !== null && (typeof questionBankId !== "string" || !BANK_ID.test(questionBankId))) return null;
    const snapshot = code === undefined || code === null ? undefined : parseSnapshot(code);
    if (snapshot === null) return null;
    const drawn = board === undefined || board === null ? undefined : parseBoard(board);
    if (drawn === null) return null;
    out.push({
      seq, speaker, text: text.trim(), startMs, endMs,
      ...(questionBankId ? { questionBankId } : {}),
      ...(snapshot ? { code: snapshot } : {}),
      ...(drawn ? { board: drawn } : {}),
    });
  }
  return out;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string) => UUID_RE.test(v);
