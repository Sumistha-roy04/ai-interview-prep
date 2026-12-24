import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, configFromSearchParams } from "./modes";

describe("configFromSearchParams", () => {
  it("preselects valid choices from a link and ignores bad ones", () => {
    const c = configFromSearchParams(new URLSearchParams("round=hr&company=amazon&difficulty=4&persona=stress"));
    expect(c).toEqual({ company: "amazon", round: "hr", difficulty: 4, persona: "stress" });
    const bad = configFromSearchParams(new URLSearchParams("round=trivia&company=netflix&difficulty=9&persona=rude"));
    expect(bad).toEqual(DEFAULT_CONFIG);
  });
});
