import { LipsyncEn } from "@met4citizen/talkinghead/modules/lipsync-en.mjs";
import { describe, expect, it } from "vitest";
import { hindiVisemes, langOf, withHindi } from "./hindi";

describe("Hindi lip-sync", () => {
  it("reads letters, vowel signs, joined and dotted consonants", () => {
    expect(hindiVisemes("नमस्ते,").visemes).toEqual(["nn", "aa", "PP", "aa", "SS", "DD", "E"]);
    expect(hindiVisemes("फ़ोन").visemes).toEqual(["FF", "O", "nn"]);
    expect(hindiVisemes("बताइए").visemes).toEqual(["PP", "aa", "DD", "aa", "I", "E"]);
  });

  it("gives shapes that follow each other in time", () => {
    const { visemes, times, durations } = hindiVisemes("ज़िम्मेदारी");
    expect(times).toHaveLength(visemes.length);
    for (let i = 1; i < times.length; i++) expect(times[i]).toBeCloseTo(times[i - 1] + durations[i - 1]);
  });

  it("moves the mouth for both languages in one sentence", () => {
    const both = withHindi(new LipsyncEn());
    for (const word of "आपने database क्यों चुना? 25".split(" ")) {
      expect(both.wordsToVisemes(both.preProcessText(word)).visemes.length, word).toBeGreaterThan(0);
    }
  });
});

it("marks Hindi text for screen readers and the voice", () => {
  expect(langOf("आपका project")).toBe("hi");
  expect(langOf("your project")).toBeUndefined();
});
