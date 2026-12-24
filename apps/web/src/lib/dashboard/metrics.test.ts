import { describe, expect, it } from "vitest";
import { addDays, dayOf, isDay, validTimeZone, weekStart } from "./dates";
import { activeDays, communicationSkills, readiness, speech, streak, technicalSkills, weaknesses, weekly } from "./metrics";
import { interview, TODAY } from "./fixtures";

describe("dates", () => {
  it("uses the student's calendar day, not UTC", () => {
    const at = new Date("2026-12-22T20:00:00Z");
    expect(dayOf(at, "Asia/Kolkata")).toBe("2026-12-23");
    expect(dayOf(at, "UTC")).toBe("2026-12-22");
  });
  it("rejects bad zones and impossible dates", () => {
    expect(validTimeZone("Mars/Base")).toBe("UTC");
    expect(isDay("2027-02-30")).toBe(false);
    expect(isDay("2027-02-28")).toBe(true);
  });
  it("starts weeks on Monday across a year boundary", () => {
    expect(weekStart("2027-01-03")).toBe("2026-12-28");
    expect(weekStart("2026-12-28")).toBe("2026-12-28");
  });
});

describe("with no activity", () => {
  it("gives no numbers at all", () => {
    expect(readiness([], TODAY)).toBeNull();
    expect(technicalSkills([])).toEqual({ overall: null, rounds: [], topics: [] });
    expect(communicationSkills([])).toEqual({ overall: null, skills: [] });
    expect(weaknesses([])).toEqual([]);
    expect(weekly([], TODAY).every((w) => w.score === null && w.interviews === 0)).toBe(true);
    expect(streak(new Set(), TODAY)).toMatchObject({ current: 0, best: 0, practisedToday: false });
  });
  it("doesn't count an interview that was opened and left", () => {
    expect(activeDays([interview({ answersGiven: 0 })]).size).toBe(0);
  });
  it("counts an unscored interview as practice but gives no readiness", () => {
    const list = [interview({ report: null })];
    expect(activeDays(list).size).toBe(1);
    expect(readiness(list, TODAY)).toBeNull();
  });
});

describe("readiness", () => {
  it("weighs scores, variety and practice, and marks a thin sample as early", () => {
    const r = readiness([interview({ overall: 80 })], TODAY)!;
    // 80*0.7 + 25*0.15 + 17*0.15
    expect(r.score).toBe(62);
    expect(r.early).toBe(true);
    expect(r.parts.reduce((s, p) => s + p.weight, 0)).toBeCloseTo(1);
  });
  it("counts the newest interview most", () => {
    const improving = [interview({ day: addDays(TODAY, -3), overall: 40 }), interview({ day: TODAY, overall: 90 })];
    const falling = [interview({ day: addDays(TODAY, -3), overall: 90 }), interview({ day: TODAY, overall: 40 })];
    expect(readiness(improving, TODAY)!.score).toBeGreaterThan(readiness(falling, TODAY)!.score);
  });
  it("reaches 100 only when every part is full", () => {
    const rounds = ["coding", "behavioral", "hr", "technical", "coding", "hr"];
    const list = rounds.map((round, n) => interview({ round, day: addDays(TODAY, -n), overall: 100 }));
    expect(readiness(list, TODAY)!.score).toBe(100);
    const five = readiness([...list, interview({ round: "system_design" })], TODAY)!;
    expect(five.parts.find((p) => p.id === "coverage")).toMatchObject({ value: 100, detail: "5 different rounds scored" });
  });
});

describe("streak", () => {
  it("keeps yesterday's streak alive until today ends", () => {
    const days = new Set([addDays(TODAY, -1), addDays(TODAY, -2)]);
    expect(streak(days, TODAY)).toMatchObject({ current: 2, best: 2, practisedToday: false });
    days.add(TODAY);
    expect(streak(days, TODAY)).toMatchObject({ current: 3, practisedToday: true });
  });
  it("breaks after a missed day and remembers the best run", () => {
    const days = new Set([-3, -4, -5].map((n) => addDays(TODAY, n)));
    expect(streak(days, TODAY)).toMatchObject({ current: 0, best: 3 });
  });
});

describe("skills and weaknesses", () => {
  const list = [
    interview({
      round: "coding",
      overall: 55,
      answers: [
        { topic: "graphs", score: 40, rubric: { clarity: 80, correctness: 30 } },
        { topic: "graphs", score: 50, rubric: { clarity: 70, correctness: 50 } },
        { topic: null, score: 10, rubric: {} },
      ],
    }),
    interview({ round: "hr", overall: 90, answers: [{ topic: "motivation", score: 90, rubric: { clarity: 90 } }] }),
  ];
  it("keeps technical rounds apart from the others", () => {
    const t = technicalSkills(list);
    expect(t.overall).toBe(55);
    expect(t.topics.map((x) => [x.id, x.score, x.samples])).toEqual([["graphs", 45, 2]]);
  });
  it("averages each communication skill over every round and leaves out unscored ones", () => {
    expect(communicationSkills(list).skills.map((s) => [s.id, s.score])).toEqual([
      ["clarity", 80],
      ["confidence", 70],
    ]);
  });
  it("lists only what scores low, lowest first", () => {
    expect(weaknesses(list).map((w) => [w.id, w.score])).toEqual([
      ["correctness", 40],
      ["graphs", 45],
    ]);
  });
});

it("averages speech only over interviews that were measured", () => {
  const measured = interview({ speech: { wordsPerMinute: 140, fillerWords: 0 } });
  expect(speech([interview(), measured])).toEqual({ pace: 140, fillers: 0 });
  expect(speech([interview()])).toEqual({ pace: null, fillers: null });
});

it("leaves a gap for a week without a score", () => {
  const w = weekly([interview({ day: TODAY, overall: 70 }), interview({ day: addDays(TODAY, -14), overall: 50 })], TODAY, 3);
  expect(w.map((x) => x.score)).toEqual([50, null, 70]);
});
