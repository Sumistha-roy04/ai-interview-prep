import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { aRound } from "./labels";
import { interview, TODAY } from "./fixtures";
import { isManualTaskKey, nextRound, recommendations, todaysTasks, type BankQuestion } from "./plan";

const questions: BankQuestion[] = [
  { id: "co-graphs-1", topic: "graphs", round: "coding", difficulty: 2, companies: ["google"], prompt: "Count the islands." },
  { id: "be-project-1", topic: "project", round: "behavioral", difficulty: 2, companies: ["google"], prompt: "Tell me about a project." },
];
const base = { interviews: [], drives: [], questions, completed: new Set<string>(), today: TODAY };
const yesterday = addDays(TODAY, -1);
const weakGraphs = interview({
  day: yesterday,
  round: "coding",
  overall: 45,
  answers: [{ topic: "graphs", score: 40, rubric: {} }],
  improvements: ["State the time complexity."],
});

describe("todaysTasks", () => {
  it("starts a new student with a first interview and a question from that round", () => {
    const tasks = todaysTasks(base);
    expect(tasks.map((t) => t.key)).toEqual(["interview:behavioral", "question:be-project-1"]);
    expect(tasks[0].title).toBe("Do your first mock interview");
    expect(tasks.every((t) => !t.done)).toBe(true);
  });
  it("aims at the weakest topic", () => {
    const tasks = todaysTasks({ ...base, interviews: [weakGraphs] });
    expect(tasks.map((t) => t.key)).toEqual(["interview:coding", `review:${weakGraphs.id}`, "question:co-graphs-1"]);
  });
  it("ticks the interview task from real activity without changing the list", () => {
    const today = interview({ round: "coding", overall: 95, answers: [{ topic: "trees", score: 95, rubric: {} }] });
    const before = todaysTasks({ ...base, interviews: [weakGraphs] });
    const after = todaysTasks({ ...base, interviews: [weakGraphs, today] });
    expect(after.map((t) => t.key)).toEqual(before.map((t) => t.key));
    expect(after[0].done).toBe(true);
  });
  it("adds a drive only when it is open and close", () => {
    const drive = { id: "d1", company: "Amazon India", role: "SDE", url: null, status: "applied" as const, date: addDays(TODAY, 5) };
    const has = (d: object) => todaysTasks({ ...base, drives: [{ ...drive, ...d }] }).some((t) => t.key === "drive:d1");
    expect(has({})).toBe(true);
    expect(has({ date: addDays(TODAY, -1) })).toBe(false);
    expect(has({ date: addDays(TODAY, 30) })).toBe(false);
    expect(has({ status: "closed" })).toBe(false);
  });
});

it("suggests an untried round when nothing is weak", () => {
  expect(nextRound([interview({ overall: 90 })], []).round).toBe("technical");
});

describe("recommendations", () => {
  it("is empty before anything is scored", () => {
    expect(recommendations([interview({ report: null })], TODAY)).toEqual([]);
  });
  it("uses the evaluator's own suggestions, without repeats", () => {
    const again = interview({ day: TODAY, improvements: ["state the time complexity.", "Give one example."] });
    const out = recommendations([weakGraphs, again], TODAY);
    expect(out[0].id).toBe("topic:graphs");
    expect(out.slice(1).map((r) => r.text)).toEqual(["state the time complexity.", "Give one example."]);
  });
});

it("only lets manual tasks be ticked by hand", () => {
  expect(isManualTaskKey("question:co-graphs-1")).toBe(true);
  expect(isManualTaskKey("interview:coding")).toBe(false);
  expect(isManualTaskKey("review:<script>")).toBe(false);
});

it("reads naturally mid-sentence", () => {
  expect([aRound("hr"), aRound("coding")]).toEqual(["an HR", "a coding"]);
});
