import { describe, expect, it } from "vitest";
import type { AnswerEvaluation } from "@/lib/report/types";
import { currentAt, placeAnswers, replayTurns, type ReplayTurn } from "./types";

const turn = (seq: number, speaker: "ai" | "user", startMs: number, endMs: number): ReplayTurn => ({ seq, speaker, text: `t${seq}`, startMs, endMs });
const answer = (seq: number) => ({ seqs: [seq], overall: 50 }) as AnswerEvaluation;
const TURNS = [
  turn(1, "ai", 0, 4000), turn(2, "user", 5000, 20000), turn(3, "ai", 21000, 24000), turn(4, "user", 25000, 30000),
  turn(5, "ai", 31000, 35000), turn(6, "user", 36000, 50000),
];

describe("placeAnswers", () => {
  it("runs an answer through its follow-up, up to the next answer", () => {
    const got = placeAnswers([answer(6), answer(2)], TURNS);
    expect(got.map((a) => [a.seqs[0], a.startMs, a.endMs])).toEqual([[2, 5000, 30000], [6, 36000, 50000]]);
  });
  it("leaves out an answer whose turn isn't there", () => {
    expect(placeAnswers([answer(9)], TURNS)).toEqual([]);
  });
});

it("finds what was being said at a moment", () => {
  expect(currentAt(TURNS, 24500)?.seq).toBe(3);
  expect(currentAt(TURNS.slice(1), 100)).toBeNull();
});

it("drops the marker that only carries the final code", () => {
  const code = { language: "python", code: "x", event: "final" };
  expect(replayTurns([TURNS[0], { ...TURNS[1], codeSnapshot: code }])).toEqual([TURNS[0]]);
});

it("drops the marker that only carries the final drawing", () => {
  const board = { components: [], connections: [], notes: [], strokes: 2 };
  const turns = [{ ...TURNS[0], boardSnapshot: board }, { ...TURNS[1], boardSnapshot: { ...board, event: "final" } }];
  expect(replayTurns(turns)).toEqual([TURNS[0]]);
});
