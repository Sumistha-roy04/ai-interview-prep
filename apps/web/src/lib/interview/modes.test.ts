import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, configFromSearchParams, roundMinutes } from "./modes";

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

describe("quick interviews", () => {
  it("are five minutes, and only for rounds that are all talking", () => {
    const from = (query: string) => configFromSearchParams(new URLSearchParams(query));
    expect(from("quick=1").quick).toBe(true);
    expect(from("quick=1&round=coding").quick).toBeUndefined();
    expect(roundMinutes("behavioral", true)).toBe(5);
    expect(roundMinutes("coding", true)).toBe(25);
  });
});
