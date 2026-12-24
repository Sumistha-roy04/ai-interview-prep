import { describe, expect, it } from "vitest";
import { checkLine, lineTip } from "./lines";
import { lineKey, parseReview, scoreResume, unusedSkills, type ReviewedLine } from "./review";
import type { ResumeProfile } from "./types";

const line = (text: string, impact: number | null = 3, section: ReviewedLine["section"] = "projects"): ReviewedLine => ({ section, about: "X", text, impact, why: "", rewrite: "" });
const profile = (skills: string[], points: string[]) =>
  ({ skills: [{ category: "", items: skills }], projects: [{ name: "Shop", dates: "", tech: ["Node.js"], points }], experience: [], achievements: [], education: [] }) as unknown as ResumeProfile;

const GOOD = "Reduced checkout time from 900 ms to 300 ms by caching product lists in Redis";

describe("checkLine", () => {
  it.each([
    [GOOD, { number: true, verb: "strong", length: "good", blank: false }],
    ["Worked on the backend", { number: false, verb: "weak", length: "short" }],
    ["Built OAuth2 login for the 2025 college fest website", { number: false, verb: "strong" }],
    ["Built search for [number of users] with p95 [40 ms]", { number: false, blank: true }],
    ["Won ₹50,000 and served 3k users", { number: true, verb: "strong" }],
    ["Speed of the site was improved", { verb: "none" }],
  ])("%s", (text, expected) => expect(checkLine(text)).toMatchObject(expected));

  it("gives one tip at a time, and none for a good line", () => {
    expect(lineTip(GOOD)).toBeNull();
    expect(lineTip("")).toBeNull();
    expect(lineTip("Worked on 5 [things]")).toMatch(/brackets/);
    expect(lineTip("Helped the team with the backend services and APIs")).toMatch(/Start with/);
  });
});

describe("scoreResume", () => {
  it("gives full marks to strong, backed-up lines", () => {
    const s = scoreResume(profile(["Redis", "NodeJS"], [GOOD]), [line(GOOD, 5)]);
    expect(s).toEqual({ overall: 100, criteria: { impact: 100, numbers: 100, keywords: 100, verbs: 100, length: 100 }, sections: [{ section: "projects", score: 100 }] });
  });
  it("scores vague lines and unused skills low", () => {
    const s = scoreResume(profile(["Kafka", "Go"], ["Worked on Google login"]), [line("Worked on Google login", 1)]);
    expect(s.overall).toBe(0);
  });
  it("leaves out what the model didn't judge", () => {
    expect(scoreResume(profile(["Redis"], [GOOD]), [line(GOOD, null)])).toMatchObject({ overall: 100, criteria: { impact: null } });
  });
  it("matches short skill names as whole words only", () => {
    expect(unusedSkills(profile(["Go", "C", "Redis"], ["Used Google Cloud", GOOD]))).toEqual(["Go", "C"]);
  });
});

it("reads a stored review back and skips anything malformed", () => {
  const s = scoreResume(profile(["Redis"], [GOOD]), [line(GOOD)]);
  const row = { overallScore: s.overall, sectionScores: { criteria: s.criteria, sections: s.sections }, suggestions: [{ section: "skills", fix: "Cut it" }, {}], rewrittenBullets: [line(GOOD), { section: "x", text: "y" }, null] };
  expect(parseReview(row)).toEqual({ ...s, fixes: [{ section: "skills", fix: "Cut it" }], lines: [line(GOOD)] });
  expect(parseReview({ overallScore: 5, sectionScores: null, suggestions: null, rewrittenBullets: null })).toMatchObject({ lines: [], fixes: [] });
});

it("matches a line whatever its punctuation", () => {
  expect(lineKey("Built it, fast. ")).toBe(lineKey("built it fast"));
});
