import { describe, expect, it } from "vitest";
import { estimateDurationMs, estimateWordTimings, splitWords } from "./timing";

describe("estimateWordTimings", () => {
  it("returns one entry per word, in order, inside the total duration", () => {
    const text = "Hi, I'm Maya. Tell me about yourself.";
    const total = 3000;
    const { words, wtimes, wdurations } = estimateWordTimings(text, total);

    expect(words).toEqual(splitWords(text));
    expect(wtimes).toHaveLength(words.length);
    expect(wdurations).toHaveLength(words.length);
    expect(wtimes[0]).toBe(0);
    for (let i = 1; i < wtimes.length; i++) expect(wtimes[i]).toBeGreaterThan(wtimes[i - 1]);
    const end = wtimes.at(-1)! + wdurations.at(-1)!;
    expect(end).toBeLessThanOrEqual(total);
  });

  it("gives longer words more time and pauses after punctuation", () => {
    const { wdurations, wtimes } = estimateWordTimings("a extraordinary. b", 2000);
    expect(wdurations[1]).toBeGreaterThan(wdurations[0]);
    const gapAfterPeriod = wtimes[2] - (wtimes[1] + wdurations[1]);
    expect(gapAfterPeriod).toBeGreaterThan(0);
  });

  it("handles empty text", () => {
    expect(estimateWordTimings("   ")).toEqual({ words: [], wtimes: [], wdurations: [] });
  });

  it("never estimates a duration under 400 ms", () => {
    expect(estimateDurationMs("Hi")).toBe(400);
  });
});
