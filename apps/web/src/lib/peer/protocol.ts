import type { BoardElement } from "@/lib/board/types";
import type { LocalLanguage } from "@/lib/coding/browser-runner";
import type { CodeLanguage, CodingProblem, RunResult } from "@/lib/coding/types";
import type { PeerRole } from "./types";

/** Messages the voice service sends over /peer (see services/voice/app/peer.py). */
export type PeerLine = { seq: number; role: PeerRole; text: string; start_ms: number; end_ms: number };

export type GuideQuestion = {
  id: string;
  topic: string;
  difficulty: number;
  prompt: string;
  follow_ups: string[];
  notes: { label: string; items: string[] }[];
};

/** What sits next to the call in coding and system design rounds. */
export type PeerWork = ({ kind: "code" } & CodingProblem) | { kind: "board"; question_id: string; prompt: string };
export type Code = { language: CodeLanguage; code: string };
export type FinishedRun = Exclude<RunResult, { status: "unavailable" }>;

export type PeerMessage =
  /** Everything about the room as it is, on joining and after every reconnection. */
  | {
      type: "room";
      role: PeerRole;
      started: boolean;
      ended: boolean;
      elapsed_ms: number;
      /** False when the voice service has no speech recognition key. */
      transcribed: boolean;
      turns: PeerLine[];
      prompt: string | null;
      work: PeerWork | null;
      code: Code | null;
      drawing: BoardElement[] | null;
      run: FinishedRun | null;
      /** Interviewer only. */
      asked: string | null;
      guide?: GuideQuestion[];
      rubric?: string[];
      notes?: unknown[];
    }
  /** Who is there. A new `call` number means the two browsers have to connect to each other afresh. */
  | { type: "peer"; here: boolean; name: string | null; call: number }
  | { type: "signal"; call: number; data: Signal }
  | { type: "started" }
  | { type: "ended" }
  | { type: "line" } & PeerLine
  /** What someone is saying right now; empty when it came to nothing. */
  | { type: "hearing"; role: PeerRole; text: string }
  | { type: "question"; prompt: string | null; work: PeerWork | null }
  | { type: "asked"; id: string | null }
  | { type: "note"; question: string; at_ms: number; points: unknown[]; follow_up: string }
  | ({ type: "code" } & Code)
  | { type: "drawing"; elements: BoardElement[] }
  | ({ type: "run_result" } & RunResult)
  /** What the failing hidden tests check. Interviewer only. */
  | { type: "failing"; checks: string[] }
  | { type: "run_local"; id: number; language: LocalLanguage; source: string }
  | { type: "next_room"; code: string }
  | { type: "notice"; message: string }
  /** The same person opened the room somewhere else. */
  | { type: "replaced" }
  | { type: "refused"; message: string };

export type Signal = { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit | null };

export function peerUrl(httpBase: string, ticket: string): string {
  const u = new URL("/peer", httpBase);
  u.searchParams.set("ticket", ticket);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  return u.toString();
}

export function parsePeerMessage(raw: unknown): PeerMessage | null {
  if (typeof raw !== "string") return null;
  try {
    const msg = JSON.parse(raw);
    return msg && typeof msg.type === "string" ? (msg as PeerMessage) : null;
  } catch {
    return null;
  }
}

/** Adds a transcript line, or replaces the one it continues. */
export function withLine(lines: PeerLine[], line: PeerLine): PeerLine[] {
  const at = lines.findIndex((l) => l.seq === line.seq);
  return at < 0 ? [...lines, line].sort((a, b) => a.seq - b.seq) : lines.with(at, line);
}
