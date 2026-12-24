import { describe, expect, it } from "vitest";
import { parseVoice, pauseNote, tone, voiceReport } from "./delivery";
import { pitchOf, pitchSpread } from "./tone";

/** A buzz with the overtones of a voice, at 48 kHz. */
const voiceAt = (hz: number, level = 0.2) =>
  Float32Array.from({ length: 2048 }, (_, i) => {
    const t = (2 * Math.PI * hz * i) / 48_000;
    return level * (0.5 * Math.sin(t) + Math.sin(2 * t) + 0.6 * Math.sin(3 * t));
  });

describe("pitchOf", () => {
  it("finds the pitch of low and high voices, not an octave of it", () => {
    for (const hz of [85, 120, 210, 330]) expect(Math.abs(pitchOf(voiceAt(hz), 48_000)! / hz - 1)).toBeLessThan(0.02);
  });
  it("ignores silence and noise", () => {
    expect(pitchOf(voiceAt(120, 0.001), 48_000)).toBeNull();
    let seed = 1;
    const noise = Float32Array.from({ length: 2048 }, () => ((seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647 - 0.5) * 0.4);
    expect(pitchOf(noise, 48_000)).toBeNull();
  });
});

describe("pitchSpread", () => {
  it("is near zero for a flat voice, counts real movement, and drops octave slips", () => {
    const flat = Array.from({ length: 100 }, () => 120);
    expect(pitchSpread(flat)).toBe(0);
    expect(pitchSpread([...flat, 240, 240])).toBe(0);
    const two = Array.from({ length: 100 }, (_, i) => 120 * 2 ** ((i % 2 ? 3 : -3) / 12));
    expect(pitchSpread(two)).toBeCloseTo(3, 0);
    expect(pitchSpread(flat.slice(0, 20))).toBeNull();
  });
});

describe("voiceReport", () => {
  it("sums up the pauses and takes the usual wait", () => {
    const turns = [{ pauses_ms: [700, 900], wait_ms: 1000 }, { pauses_ms: [], wait_ms: null }, { pauses_ms: [1400], wait_ms: 3000 }, { pauses_ms: [], wait_ms: 1500 }];
    const r = voiceReport(turns, 2.44)!;
    expect(r).toEqual({ pauses: 3, avgPauseMs: 1000, longestPauseMs: 1400, waitMs: 1500, toneSemitones: 2.4 });
    expect(parseVoice(JSON.parse(JSON.stringify(r)))).toEqual(r);
    expect(pauseNote(r)).toContain("1.0 s");
    expect(tone(r).label).toBe("Lively");
  });
  it("says nothing about an interview with typed answers, or about junk", () => {
    expect(voiceReport([], null)).toBeNull();
    for (const junk of [null, 3, [], {}, { pauses: "many" }]) expect(parseVoice(junk)).toBeNull();
  });
});
