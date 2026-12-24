import { describe, expect, it } from "vitest";
import { jobName, mustHaveLine, parseRequirements, type Requirement } from "./types";

const req = (over: Partial<Requirement> = {}): Requirement => ({
  name: "Redis", quote: "experience with Redis", importance: "must", status: "shown", evidence: "Redis", advice: "", ...over,
});

describe("parseRequirements", () => {
  it("keeps good entries and skips broken ones", () => {
    const good = req();
    expect(parseRequirements([good, { ...good, status: "maybe" }, null, { ...good, name: "" }])).toEqual([good]);
    expect(parseRequirements("nope")).toEqual([]);
  });
});

it("counts only must-haves that are fully shown", () => {
  const list = [req(), req({ status: "partial" }), req({ importance: "nice" })];
  expect(mustHaveLine(list)).toBe("You show 1 of the 2 must-haves.");
  expect(mustHaveLine([req(), req()])).toBe("You show all 2 must-haves.");
  expect(mustHaveLine([req({ status: "missing" })])).toBe("You don't show the one must-have yet.");
  expect(mustHaveLine([req({ importance: "nice" })])).toBe("The posting lists no hard requirements.");
});

it("names a job from whatever the posting gave", () => {
  expect(jobName({ title: "SDE 1", company: "Orbit" })).toBe("SDE 1 at Orbit");
  expect(jobName({ title: null, company: "" })).toBe("Untitled job");
});
