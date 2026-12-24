import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dashboard/dates";
import { interview, TODAY } from "@/lib/dashboard/fixtures";
import { activeDays } from "@/lib/dashboard/metrics";
import type { BankQuestion } from "@/lib/dashboard/plan";
import { COMPANY_MODES } from "@/lib/interview/modes";
import { parsePlanForm } from "./input";
import { interviewTicks, planProgress, studyKey, type StudyPlan } from "./progress";
import { companyReadiness, LOOPS } from "./readiness";
import { buildPlan, DAILY_MINUTES, focusTopics, PLAN_LENGTHS } from "./schedule";

type Raw = { id: string; topic: string; round_type: string; difficulty: number; companies: string[]; prompt: string };
const bank: BankQuestion[] = (
  JSON.parse(readFileSync("../../services/voice/app/data/questions.json", "utf8")) as { questions: Raw[] }
).questions.map(({ round_type, ...q }) => ({ ...q, round: round_type }));

const weakGraphs = interview({
  day: addDays(TODAY, -1),
  round: "coding",
  overall: 45,
  answers: [{ topic: "graphs", score: 40, rubric: { examples: 30 } }],
});
const weakOs = interview({ day: addDays(TODAY, -2), round: "technical", overall: 40, answers: [{ topic: "os", score: 20, rubric: {} }] });

describe("companyReadiness", () => {
  it("has weights that add up to 1", () => {
    for (const loop of Object.values(LOOPS)) expect(loop.reduce((s, r) => s + r.weight, 0)).toBeCloseTo(1);
  });
  it("has no score until one of the company's rounds is scored", () => {
    expect(companyReadiness([], "google").score).toBeNull();
    expect(companyReadiness([interview({ round: "hr" })], "google").score).toBeNull();
  });
  it("counts an untested round as 0 and points at the biggest gain", () => {
    const r = companyReadiness([interview({ round: "coding", overall: 80 })], "google");
    expect(r.score).toBe(40);
    expect(r.next.round).toBe("behavioral");
  });
  it("trusts the company's own mode more than another's", () => {
    const own = interview({ round: "behavioral", company: "amazon", overall: 90 });
    const other = interview({ round: "behavioral", company: "google", overall: 30 });
    const value = (c: "amazon" | "google") => companyReadiness([own, other], c).rounds.find((r) => r.round === "behavioral")!.value;
    expect(value("amazon")).toBeGreaterThan(60);
    expect(value("google")).toBeLessThan(60);
  });
  it("counts warm-up interviews for less", () => {
    const at = (difficulty: number) => companyReadiness([interview({ round: "coding", overall: 90, difficulty })], "google").score!;
    expect(at(1)).toBeLessThan(at(2));
    expect(at(2)).toBeLessThan(at(3));
  });
});

describe("focusTopics", () => {
  it("puts weak topics first, the target company's rounds before others", () => {
    const focus = focusTopics([weakGraphs, weakOs], bank, "amazon", 4).map((f) => f.topic);
    expect(focus.slice(0, 2)).toEqual(["graphs", "os"]); // os scores lower, but Amazon's loop has no technical round
    expect(new Set(focus).size).toBe(4);
  });
  it("skips weak topics the question bank doesn't have", () => {
    const own = interview({ round: "resume", answers: [{ topic: "my thesis", score: 10, rubric: {} }] });
    expect(focusTopics([own], bank, "google", 5).map((f) => f.topic)).not.toContain("my thesis");
  });
});

describe("buildPlan", () => {
  const histories = { none: [], some: [weakGraphs, weakOs] };
  it("fills every day within the time given, for every company, length and history", () => {
    for (const { id: company } of COMPANY_MODES)
      for (const days of [1, 2, 3, ...PLAN_LENGTHS])
        for (const minutes of DAILY_MINUTES)
          for (const interviews of Object.values(histories)) {
            const { tasks } = buildPlan({ interviews, questions: bank, company, days, minutes });
            for (let day = 0; day < days; day++) {
              const that = tasks.filter((t) => t.day === day);
              const where = `${company} ${days}d ${minutes}m day ${day}`;
              expect(that.length, where).toBeGreaterThan(0);
              expect(that.reduce((s, t) => s + t.minutes, 0), where).toBeLessThanOrEqual(minutes);
              expect(that.map((t) => t.position), where).toEqual(that.map((_, i) => i));
            }
          }
  });
  const plan = buildPlan({ interviews: histories.some, questions: bank, company: "google", days: 14, minutes: 45 });
  it("starts on the weakest topic and brings it back later", () => {
    const days = plan.tasks.filter((t) => t.topic === "os" && t.kind === "question").map((t) => t.day);
    expect(plan.tasks.find((t) => t.kind === "drill")!.topic).toBe("os");
    expect(days.length).toBeGreaterThanOrEqual(3);
    expect(new Set(days).size).toBe(days.length);
  });
  it("aims the first interview at a weak topic of its round", () => {
    const first = plan.tasks.find((t) => t.kind === "interview")!;
    expect([first.round, first.topic]).toEqual(["coding", "graphs"]);
  });
  it("only teaches a topic once, before its first question", () => {
    for (const { topic } of plan.focus) {
      const mine = plan.tasks.filter((t) => t.topic === topic && t.kind !== "interview");
      expect(mine.filter((t) => t.kind === "drill").length).toBeLessThanOrEqual(1);
      if (mine.length) expect(mine[0].kind).toBe("drill");
    }
  });
  it("works on the weakest answer quality when going over feedback", () => {
    expect(plan.tasks.find((t) => t.kind === "review")!.topic).toBe("examples");
  });
  it("rebuilds from part way without going over today's time", () => {
    const { tasks } = buildPlan({ interviews: histories.some, questions: bank, company: "google", days: 14, minutes: 45, from: 5, used: 40 });
    expect(Math.min(...tasks.map((t) => t.day))).toBeGreaterThanOrEqual(5);
    expect(tasks.filter((t) => t.day === 5).reduce((s, t) => s + t.minutes, 0)).toBeLessThanOrEqual(5);
  });
});

it("doesn't teach a topic again once its exercise is done", () => {
  const { tasks } = buildPlan({ interviews: [weakOs], questions: bank, company: "google", days: 14, minutes: 30, from: 3, learned: new Set(["os"]) });
  const os = tasks.filter((t) => t.topic === "os" && t.kind !== "interview");
  expect(os.length).toBeGreaterThan(0);
  expect(os.every((t) => t.kind === "question")).toBe(true);
});

describe("planProgress", () => {
  const start = addDays(TODAY, -2);
  const task = (id: string, day: number, kind: "interview" | "drill", round: "coding" | "hr" = "coding") => ({
    id, day, position: 0, kind, round, topic: kind === "drill" ? "graphs" : null, difficulty: 2, minutes: 10, task: "x",
  });
  const plan: StudyPlan = {
    company: "google", startDay: start, days: 4, dailyMinutes: 30, interviewDate: null, focus: ["graphs"],
    builtAt: new Date(`${start}T00:00:00Z`),
    tasks: [task("a", 0, "interview"), task("b", 1, "drill"), task("c", 2, "interview"), task("d", 3, "interview")],
  };
  const coding = (day: string, over = {}) => interview({ day, round: "coding", ...over });

  it("ticks one planned interview per interview, never one planned for later", () => {
    expect([...interviewTicks(plan, [coding(start)])]).toEqual(["a"]);
    expect([...interviewTicks(plan, [coding(TODAY)])]).toEqual(["a"]);
    expect([...interviewTicks(plan, [coding(TODAY), coding(TODAY), coding(TODAY)])]).toEqual(["a", "c"]);
  });
  it("ignores other rounds, empty interviews and ones from before the plan", () => {
    const others = [interview({ day: start, round: "hr" }), coding(start, { answersGiven: 0 }), coding(addDays(start, -1))];
    expect(interviewTicks(plan, others).size).toBe(0);
  });
  it("lists what was missed and what's done", () => {
    const p = planProgress(plan, [coding(start)], new Set([studyKey("zzz")]), TODAY);
    expect(p.index).toBe(2);
    expect(p.today.map((t) => t.id)).toEqual(["c"]);
    expect(p.missed.map((t) => t.id)).toEqual(["b"]);
    expect([p.done, p.total, p.minutesDone, p.newScores, p.over]).toEqual([1, 4, 10, 1, false]);
    expect(planProgress(plan, [], new Set(), addDays(TODAY, 2)).over).toBe(true);
  });
});

describe("parsePlanForm", () => {
  const ok = { company: "google", minutes: "30", days: "14", date: "" };
  it("stops the day before the interview, or after 4 weeks", () => {
    const days = (date: string) => {
      const r = parsePlanForm({ ...ok, date }, TODAY);
      return r.ok ? r.settings.days : r.error;
    };
    expect(days(addDays(TODAY, 1))).toBe(1);
    expect(days(addDays(TODAY, 10))).toBe(10);
    expect(days(addDays(TODAY, 90))).toBe(28);
    expect(days(TODAY)).toMatch(/after today/);
    expect(days("2027-02-30")).toMatch(/real date/);
  });
  it("refuses values the form doesn't offer", () => {
    expect(parsePlanForm(ok, TODAY).ok).toBe(true);
    for (const bad of [{ company: "netflix" }, { minutes: "600" }, { days: "500" }]) expect(parsePlanForm({ ...ok, ...bad }, TODAY).ok).toBe(false);
  });
});

it("counts days with a ticked task towards the streak", () => {
  expect([...activeDays([], [TODAY])]).toEqual([TODAY]);
});
