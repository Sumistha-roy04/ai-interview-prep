import { describe, expect, it } from "vitest";
import { outOfTen, parseEvaluation, topicLabel } from "./types";

const answer = {
  seqs: [4],
  question: "Why?",
  answer: "Because",
  topic: "conflict_m",
  overall: 52,
  is_weak: true,
  scores: { relevance: 80, clarity: 140, technical_correctness: null, made_up: 5 },
  verdict: "Thin.",
  good: ["short"],
  missing: [],
  mistakes: [3, ""],
  better_answer: "I would…",
  follow_ups: ["How?"],
  suggestions: ["Add numbers"],
};
const reply = {
  scored: true,
  overall: 52,
  accuracy: null,
  confidence: 70,
  communication: 60,
  relevance: 80,
  summary: "Fine.",
  strengths: ["s"],
  improvements: ["i"],
  answers: [answer],
  unscored_answers: 2,
  delivery: { words: 100, wpm: 140, filler_count: 3, filler_words: { um: 3 } },
};

describe("parseEvaluation", () => {
  it("reads the code of a live coding round the same way from the service and from storage", () => {
    const code = {
      language: "python", code: "x", written: true, passed: 4, total: 6, failing: ["zeros"], problem: "", runs: 2, hints_used: 1,
      hints_total: 3, attempts: [{ at_ms: 5, language: "python", code: "y", passed: 1, total: 6 }, { language: "cobol" }],
      review: { summary: "Fine.", time_complexity: "O(n)", space_complexity: "O(1)", issues: [] },
    };
    const first = parseEvaluation({ ...reply, code });
    if (!first?.scored) throw new Error("expected a report");
    expect(first.code).toMatchObject({ passed: 4, hintsUsed: 1, hintsTotal: 3, review: { timeComplexity: "O(n)" } });
    expect(first.code?.attempts).toHaveLength(1);
    expect(parseEvaluation(JSON.parse(JSON.stringify(first)))).toEqual(first);
    expect(parseEvaluation(reply)).toMatchObject({ code: null });
  });

  it("reads the whiteboard of a system design round the same way from the service and from storage", () => {
    const review = { summary: "Works.", strengths: ["Cache"], gaps: ["One database", 3] };
    const first = parseEvaluation({ ...reply, board: { review } });
    if (!first?.scored) throw new Error("expected a report");
    expect(first.board).toEqual({ elements: [], review: { ...review, gaps: ["One database"] } });
    first.board!.elements = [{ type: "rectangle", link: null }];
    expect(parseEvaluation(JSON.parse(JSON.stringify(first)))).toEqual(first);
    expect(parseEvaluation({ ...reply, board: { review: null } })).toMatchObject({ board: null });
  });

  it("reads the voice service's reply and keeps scores in range", () => {
    const r = parseEvaluation(reply);
    if (!r?.scored) throw new Error("expected a report");
    expect(r.answers[0]).toMatchObject({ isWeak: true, betterAnswer: "I would…", followUps: ["How?"], mistakes: [] });
    expect(r.answers[0].scores).toMatchObject({ relevance: 80, clarity: 100, technical_correctness: null });
    expect(r.answers[0].scores).not.toHaveProperty("made_up");
    expect(r).toMatchObject({ accuracy: null, unscoredAnswers: 2, delivery: { fillerCount: 3 } });
  });

  it("reads its own output back unchanged, as the browser does", () => {
    const once = parseEvaluation(reply);
    expect(parseEvaluation(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });

  it("passes on interviews that are too short and rejects anything else", () => {
    expect(parseEvaluation({ scored: false, reason: "too_short" })).toEqual({ scored: false, reason: "too_short" });
    for (const bad of [null, "x", {}, { ...reply, answers: [] }, { ...reply, overall: "high" }]) {
      expect(parseEvaluation(bad)).toBeNull();
    }
  });
});

it("formats topics and scores for people", () => {
  expect([topicLabel("arrays_hashing"), topicLabel("conflict_m")]).toEqual(["Arrays hashing", "Conflict"]);
  expect([outOfTen(52), outOfTen(80), outOfTen(100)]).toEqual(["5.2", "8", "10"]);
});
