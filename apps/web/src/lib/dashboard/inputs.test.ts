import { describe, expect, it } from "vitest";
import { parseDrive } from "./drive-input";
import { toRubric } from "./evaluation";
import { parseOpenings, rankOpenings } from "./openings";

describe("parseDrive", () => {
  const ok = { company: " TCS ", role: "Ninja", date: "2027-01-10", url: "nextstep.tcs.com" };
  it("trims, and completes a bare link", () => {
    expect(parseDrive(ok)).toEqual({
      ok: true,
      drive: { company: "TCS", role: "Ninja", date: "2027-01-10", url: "https://nextstep.tcs.com/" },
    });
  });
  it("allows a drive with no date or link yet", () => {
    expect(parseDrive({ company: "TCS", role: "Ninja" })).toMatchObject({ ok: true, drive: { date: null, url: null } });
  });
  it.each([
    [{ ...ok, company: " " }],
    [{ ...ok, role: "" }],
    [{ ...ok, date: "2027-02-31" }],
    [{ ...ok, url: "javascript:alert(1)" }],
    [{ ...ok, url: "data:text/html,x" }],
  ])("refuses %j", (v) => expect(parseDrive(v).ok).toBe(false));
});

describe("openings", () => {
  const job = (o: object) => ({
    id: 1,
    title: "Software Engineer, New Grad",
    absolute_url: "https://boards.greenhouse.io/x/jobs/1",
    updated_at: "2026-12-01T00:00:00Z",
    location: { name: "Bengaluru, India" },
    ...o,
  });
  it("keeps early-career tech roles in India", () => {
    const jobs = [
      job({}),
      job({ title: "Software Engineering Intern" }),
      job({ id: 2 }),
      job({ title: "Associate Technical Services Engineer" }),
      job({ title: "DataOps Engineer I" }),
      job({ title: "Staff Engineer I" }),
      job({ title: "Software Engineer II" }),
      job({ title: "Internal Tools Engineer" }),
      job({ title: "Sales Intern" }),
      job({ location: { name: "Indianapolis, Indiana" } }),
      job({ location: null }),
      job({ absolute_url: "javascript:alert(1)" }),
    ];
    expect(parseOpenings({ jobs }, "X").map((o) => o.role)).toEqual([
      "Software Engineer, New Grad",
      "Software Engineering Intern",
      "Associate Technical Services Engineer",
      "DataOps Engineer I",
    ]);
  });
  it("survives an unexpected response", () => {
    expect(parseOpenings(null, "X")).toEqual([]);
    expect(parseOpenings({ jobs: [null, 3, {}] }, "X")).toEqual([]);
  });
  it("puts target companies first", () => {
    const o = (company: string, updated: string) => ({ id: company, company, role: "r", location: "l", url: "u", updated });
    expect(rankOpenings([o("A", "2026-12-02"), o("B", "2026-12-01")], ["b"]).map((x) => x.company)).toEqual(["B", "A"]);
  });
});

it("drops rubric values that aren't scores", () => {
  expect(toRubric({ clarity: 80, relevance: null, practical_examples: "9", technical_correctness: 400, conceptual_understanding: 60, other: 5 })).toEqual({
    clarity: 80,
    understanding: 60,
  });
});
