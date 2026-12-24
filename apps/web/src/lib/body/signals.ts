import { MAX_TIMELINE, type BodyPoint, type BodyReport } from "./types";

/** What public/body/worker.js sends back for one webcam frame. */
export type RawSample = {
  at: number;
  /** Frame width over height, because landmark coordinates run from 0 to 1 both ways. */
  aspect: number;
  face: { matrix: number[]; shapes: Record<string, number> } | null;
  pose: { nose: Point; left: Point; right: Point } | null;
};
type Point = { x: number; y: number; seen: number };

export type Sample = {
  at: number;
  /** Where the face points, eyes included, in degrees from the camera. Null mid-blink. */
  gaze: { yaw: number; pitch: number } | null;
  face: boolean;
  smiling: boolean;
  posture: { tilt: number; height: number; centre: number } | null;
  /** The middle of the shoulders and the distance between them, in frame heights. */
  shoulders: { x: number; y: number; width: number } | null;
  /** Typing or coding: eyes belong on the keyboard and the editor, so eye contact isn't counted. */
  busy: boolean;
};

const DEG = 180 / Math.PI;
// How far the eyes turn, roughly, when MediaPipe's look-left (or up) score is 1. Checked against rendered heads turned by
// known angles: sideways lands within about 5 degrees, but up and down is weak, so the head decides most of that.
const EYE_YAW = 35;
const EYE_PITCH = 15;
const BLINKING = 0.5;
const SMILE = 0.4;

const SHOULDERS_SEEN = 0.6;

// Looking at the interviewer, on a laptop at arm's length, stays inside this cone. Glancing at notes doesn't.
const CONE_YAW = 14;
const CONE_PITCH = 10;
// Webcams sit above, below or beside the screen, so "straight ahead" is taken from the first seconds of the greeting.
// It can only move this far, or someone who starts off looking away would have that count as eye contact.
const MAX_OFFSET = 20;
const USUAL_PITCH = -10; // level heads read as slightly down
const BASELINE_SAMPLES = 24;

const LEAN_DEG = 8;
const SLOUCH = 0.82; // of the starting height of the head above the shoulders
const EDGE = 0.24; // the middle of the shoulders this close to a side of the picture is off-centre

// The shoulders moving this much of their own width between two frames is shifting in the chair, not breathing or talking.
const SHIFT = 0.06;
const MAX_STEP_MS = 1000; // frames further apart than this can't be compared

const MIN_SAMPLES = 30;
const MIN_BUCKET_MS = 30_000;
const MIN_PER_BUCKET = 8;

export function readSample(raw: RawSample, busy: boolean): Sample {
  const shapes = raw.face?.shapes ?? {};
  const of = (name: string) => shapes[name] ?? 0;
  const blinking = (of("eyeBlinkLeft") + of("eyeBlinkRight")) / 2 > BLINKING;
  let gaze: Sample["gaze"] = null;
  if (raw.face && !blinking) {
    // The third column of the (column-major) head matrix is the direction the face points in. Positive yaw is the
    // person's own left, and positive pitch is up.
    const [x, y, z] = raw.face.matrix.slice(8, 11);
    const eyesLeft = (of("eyeLookOutLeft") - of("eyeLookInLeft") + of("eyeLookInRight") - of("eyeLookOutRight")) / 2;
    const eyesUp = (of("eyeLookUpLeft") + of("eyeLookUpRight") - of("eyeLookDownLeft") - of("eyeLookDownRight")) / 2;
    gaze = {
      yaw: Math.atan2(x, z) * DEG + eyesLeft * EYE_YAW,
      pitch: Math.atan2(y, Math.hypot(x, z)) * DEG + eyesUp * EYE_PITCH,
    };
  }
  let posture: Sample["posture"] = null;
  let shoulders: Sample["shoulders"] = null;
  if (raw.pose && raw.pose.left.seen >= SHOULDERS_SEEN && raw.pose.right.seen >= SHOULDERS_SEEN) {
    const { nose, left, right } = raw.pose;
    const dx = Math.abs(left.x - right.x) * raw.aspect;
    const dy = left.y - right.y;
    const width = Math.hypot(dx, dy);
    if (width > 0.05) {
      posture = {
        tilt: Math.abs(Math.atan2(dy, dx)) * DEG,
        height: ((left.y + right.y) / 2 - nose.y) / width,
        centre: (left.x + right.x) / 2,
      };
      shoulders = { x: ((left.x + right.x) / 2) * raw.aspect, y: (left.y + right.y) / 2, width };
    }
  }
  return {
    at: raw.at,
    gaze,
    face: raw.face !== null,
    smiling: (of("mouthSmileLeft") + of("mouthSmileRight")) / 2 > SMILE,
    posture,
    shoulders,
    busy,
  };
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const clamp = (v: number, limit: number) => Math.min(limit, Math.max(-limit, v));
const pct = (n: number, of: number) => Math.round((n / of) * 100);

/** For each pair of neighbouring frames, whether the candidate shifted between them. Reaching for the keyboard doesn't count. */
function shifts(samples: Sample[]): boolean[] {
  return samples.slice(1).flatMap((s, i) => {
    const [a, b] = [samples[i].shoulders, s.shoulders];
    if (!a || !b || s.busy || samples[i].busy || s.at - samples[i].at > MAX_STEP_MS) return [];
    return [Math.hypot(b.x - a.x, b.y - a.y) > SHIFT * a.width];
  });
}

/** Turns every sample of an interview into the report. Null when the camera never showed enough to go on. */
export function summarise(samples: Sample[]): BodyReport | null {
  const faces = samples.filter((s) => s.face);
  const looking = samples.filter((s) => s.gaze && !s.busy);
  const seated = samples.filter((s) => s.posture);
  if (faces.length < MIN_SAMPLES && seated.length < MIN_SAMPLES) return null;

  const start = looking.slice(0, BASELINE_SAMPLES).map((s) => s.gaze!);
  const yaw0 = clamp(median(start.map((g) => g.yaw)), MAX_OFFSET);
  const pitch0 = USUAL_PITCH + clamp(median(start.map((g) => g.pitch)) - USUAL_PITCH, MAX_OFFSET);
  const contact = (s: Sample) => Math.abs(s.gaze!.yaw - yaw0) <= CONE_YAW && Math.abs(s.gaze!.pitch - pitch0) <= CONE_PITCH;

  const height0 = median(seated.slice(0, BASELINE_SAMPLES).map((s) => s.posture!.height));
  const slouched = (s: Sample) => s.posture!.height < height0 * SLOUCH;
  const leaning = (s: Sample) => s.posture!.tilt > LEAN_DEG;
  const offCentre = (s: Sample) => s.posture!.centre < EDGE || s.posture!.centre > 1 - EDGE;
  const upright = (s: Sample) => !slouched(s) && !leaning(s) && !offCentre(s);

  const share = (of: Sample[], is: (s: Sample) => boolean, min = MIN_SAMPLES) =>
    of.length >= min ? pct(of.filter(is).length, of.length) : null;

  const moved = shifts(samples);
  const first = samples[0].at;
  const total = samples.at(-1)!.at - first;
  const bucketMs = Math.max(1, Math.ceil(total / MAX_TIMELINE / MIN_BUCKET_MS)) * MIN_BUCKET_MS;
  const timeline: BodyPoint[] = [];
  for (let atMs = 0; atMs < total && timeline.length < MAX_TIMELINE; atMs += bucketMs) {
    const within = (s: Sample) => s.at - first >= atMs && s.at - first < atMs + bucketMs;
    timeline.push({
      atMs,
      eyeContact: share(looking.filter(within), contact, MIN_PER_BUCKET),
      posture: share(seated.filter(within), upright, MIN_PER_BUCKET),
    });
  }

  return {
    seconds: Math.round(total / 1000),
    eyeContactPct: share(looking, contact),
    posturePct: share(seated, upright),
    smilePct: share(faces, (s) => s.smiling),
    stillPct: moved.length >= MIN_SAMPLES ? 100 - pct(moved.filter(Boolean).length, moved.length) : null,
    slouchPct: share(seated, slouched) ?? 0,
    leanPct: share(seated, leaning) ?? 0,
    offCentrePct: share(seated, offCentre) ?? 0,
    outOfViewPct: 100 - pct(faces.length, samples.length),
    timeline,
  };
}
