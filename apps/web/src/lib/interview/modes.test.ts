import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, configFromSearchParams } from "./modes";

describe("configFromSearchParams", () => {
  it("preselects valid choices from a link and ignores bad ones", () => {
    const c = configFromSearchParams(new URLSearchParams("round=hr&company=amazon&difficulty=4&persona=stress&language=hi"));
    expect(c).toEqual({ company: "amazon", round: "hr", difficulty: 4, persona: "stress", language: "hi" });
    expect(configFromSearchParams(new URLSearchParams("round=coding&topic=graphs")).topic).toBe("graphs");
    expect(configFromSearchParams(new URLSearchParams("round=coding&topic=<b>")).topic).toBeUndefined();
    expect(configFromSearchParams(new URLSearchParams("topic=graphs")).topic).toBeUndefined();
    const bad = configFromSearchParams(new URLSearchParams("round=trivia&company=netflix&difficulty=9&persona=rude&language=xx"));
    expect(bad).toEqual(DEFAULT_CONFIG);
  });
});
