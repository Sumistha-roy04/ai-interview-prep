import { parseBoard } from "@/lib/board/types";
import { parseSnapshot } from "@/lib/coding/types";
import type { AnswerEvaluation } from "@/lib/report/types";

export const RECORDINGS_BUCKET = "recordings";
/** The bucket's own limit; recording stops a little before it. */
export const MAX_RECORDING_BYTES = 50 * 1024 * 1024;

export const RECORDING_TYPES = { webm: "video/webm", mp4: "video/mp4" } as const;
export type RecordingExt = keyof typeof RECORDING_TYPES;
export const isRecordingExt = (v: unknown): v is RecordingExt => v === "webm" || v === "mp4";

/** Storage rules only let people into the folder named after their own user id. */
export const recordingPath = (userId: string, sessionId: string, ext: RecordingExt) => `${userId}/${sessionId}.${ext}`;

export type ReplayTurn = { seq: number; speaker: "ai" | "user"; text: string; startMs: number; endMs: number };
export type ReplayAnswer = AnswerEvaluation & { startMs: number; endMs: number };

type Snapshots = { codeSnapshot?: unknown; boardSnapshot?: unknown };

/** False for turns the app wrote: a test run, or the marker that carries the final code or drawing. */
export const isSpoken = (t: Snapshots): boolean => !parseSnapshot(t.codeSnapshot)?.event && !parseBoard(t.boardSnapshot)?.event;

/** Turns as they were said, without the marker that carries the final code or drawing. */
export function replayTurns(turns: (ReplayTurn & Snapshots)[]): ReplayTurn[] {
  return turns
    .filter((t) => parseSnapshot(t.codeSnapshot)?.event !== "final" && parseBoard(t.boardSnapshot)?.event !== "final")
    .map(({ seq, speaker, text, startMs, endMs }) => ({ seq, speaker, text, startMs, endMs }));
}

/** When each scored answer starts and ends. An answer runs through its follow-ups, up to the next answer's question. */
export function placeAnswers(answers: AnswerEvaluation[], turns: ReplayTurn[]): ReplayAnswer[] {
  const starts = answers.map((a) => a.seqs[0]).sort((a, b) => a - b);
  return answers
    .flatMap((a) => {
      const first = turns.findIndex((t) => t.seq === a.seqs[0]);
      if (first < 0) return [];
      const next = starts.find((s) => s > a.seqs[0]) ?? Infinity;
      const said = turns.filter((t) => t.speaker === "user" && t.seq >= a.seqs[0] && t.seq < next);
      return [{ ...a, startMs: turns[first].startMs, endMs: said.at(-1)!.endMs }];
    })
    .sort((a, b) => a.startMs - b.startMs);
}

/** The last one that has started by `ms`, or null before the first. */
export function currentAt<T extends { startMs: number }>(items: T[], ms: number): T | null {
  let found: T | null = null;
  for (const item of items) if (item.startMs <= ms) found = item;
  return found;
}
