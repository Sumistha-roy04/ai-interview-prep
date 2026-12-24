import { describe, expect, it } from "vitest";
import { eyeContactNote, lowPoint, postureNote } from "./notes";
import { readSample, summarise, type RawSample, type Sample } from "./signals";
import { parseBody, type BodyReport } from "./types";

const DEG = Math.PI / 180;
/** A frame with the head turned `yaw` and tipped `pitch` degrees, sitting straight unless told otherwise. */
function frame(o: { yaw?: number; pitch?: number; shapes?: Record<string, number>; nose?: number; tilt?: number; x?: number } = {}): RawSample {
  const { yaw = 0, pitch = 0, shapes = {}, nose = 0.4, tilt = 0, x = 0.5 } = o;
  const matrix = new Array<number>(16).fill(0);
  matrix[8] = Math.sin(yaw * DEG) * Math.cos(pitch * DEG);
  matrix[9] = Math.sin(pitch * DEG);
  matrix[10] = Math.cos(yaw * DEG) * Math.cos(pitch * DEG);
  const drop = Math.tan(tilt * DEG) * 0.4;
  return {
    at: 0,
    aspect: 1,
    face: { matrix, shapes },
    pose: {
      nose: { x, y: nose, seen: 1 },
      left: { x: x + 0.2, y: 0.8 + drop / 2, seen: 1 },
      right: { x: x - 0.2, y: 0.8 - drop / 2, seen: 1 },
    },
  };
}
/** Samples 400 ms apart, `count` of each kind, in order. */
const run = (...parts: [number, RawSample, boolean?][]): Sample[] =>
  parts.flatMap(([count, raw, busy]) => Array.from({ length: count }, () => readSample(raw, busy ?? false))).map((s, i) => ({ ...s, at: i * 400 }));

describe("summarise", () => {
  it("counts looking at the interviewer, and looking away with the head or only the eyes", () => {
    const eyesOnly = frame({ shapes: { eyeLookOutLeft: 0.8, eyeLookInRight: 0.8 } });
    const r = summarise(run([100, frame()], [50, frame({ yaw: 30 })], [50, eyesOnly]))!;
    expect(r).toMatchObject({ eyeContactPct: 50, posturePct: 100, seconds: 80, outOfViewPct: 0 });
  });

  it("allows for a camera that isn't straight ahead, but not for starting off looking away", () => {
    expect(summarise(run([100, frame({ pitch: -16, yaw: 8 })]))!.eyeContactPct).toBe(100);
    expect(summarise(run([100, frame({ yaw: 45 })]))!.eyeContactPct).toBe(0);
  });

  it("leaves blinks, and time spent typing, out of eye contact", () => {
    const down = frame({ pitch: -35 });
    const blink = frame({ shapes: { eyeBlinkLeft: 1, eyeBlinkRight: 1, eyeLookDownLeft: 1, eyeLookDownRight: 1 } });
    expect(summarise(run([60, frame()], [20, blink], [60, down, true]))!.eyeContactPct).toBe(100);
    expect(summarise(run([60, frame()], [60, down]))!.eyeContactPct).toBe(50);
  });

  it("says what was wrong with the posture", () => {
    const r = summarise(run([50, frame()], [20, frame({ nose: 0.55 })], [20, frame({ tilt: 12 })], [10, frame({ x: 0.2 })]))!;
    expect(r).toMatchObject({ posturePct: 50, slouchPct: 20, leanPct: 20, offCentrePct: 10 });
  });

  it("tells shifting about from small movements, and leaves out typing", () => {
    const sway = (by: number, busy = false) =>
      Array.from({ length: 100 }, (_, i) => [1, frame({ x: 0.5 + (i % 2 ? by : 0) }), busy] as [number, RawSample, boolean]);
    expect(summarise(run(...sway(0.01)))!.stillPct).toBe(100);
    expect(summarise(run(...sway(0.05)))!.stillPct).toBe(0);
    expect(summarise(run([100, frame()], ...sway(0.05, true)))!.stillPct).toBe(100);
  });

  it("measures smiles and time out of the picture", () => {
    const smile = frame({ shapes: { mouthSmileLeft: 0.7, mouthSmileRight: 0.6 } });
    const gone: RawSample = { at: 0, aspect: 1, face: null, pose: null };
    expect(summarise(run([75, frame()], [25, smile], [100, gone]))).toMatchObject({ smilePct: 25, outOfViewPct: 50, eyeContactPct: 100 });
    expect(summarise(run([100, gone]))).toBeNull();
    expect(summarise(run([10, frame()]))).toBeNull();
  });

  it("keeps the timeline short however long the interview is, and finds the low point", () => {
    const r = summarise(run([1500, frame()], [150, frame({ yaw: 40 })], [2100, frame()]))!;
    expect(r.timeline.length).toBeLessThanOrEqual(20);
    expect(lowPoint(r)?.atMs).toBeGreaterThanOrEqual(540_000);
    expect(lowPoint(r)?.atMs).toBeLessThanOrEqual(660_000);
    expect(parseBody(JSON.parse(JSON.stringify(r)))).toEqual(r);
  });
});

describe("parseBody", () => {
  it("rejects anything with nothing measured and keeps numbers in range", () => {
    for (const bad of [null, "x", [], {}, { eyeContactPct: "90" }]) expect(parseBody(bad)).toBeNull();
    const r = parseBody({ eyeContactPct: 300, posturePct: -4, timeline: Array(50).fill({ atMs: 1, eyeContact: 5, extra: 1 }) })!;
    expect(r).toMatchObject({ eyeContactPct: 100, posturePct: 0, smilePct: null });
    expect(r.timeline).toHaveLength(20);
    expect(r.timeline[0]).toEqual({ atMs: 1, eyeContact: 5, posture: null });
  });
});

it("names the biggest posture problem", () => {
  const base = parseBody({ posturePct: 60, slouchPct: 10, leanPct: 25, offCentrePct: 5 }) as BodyReport;
  expect(postureNote(base)).toContain("one side 25%");
  expect(eyeContactNote(base)).toContain("Too little");
});
