/** What the camera showed over one interview. Percentages are of the time each thing could be seen. */
export type BodyReport = {
  /** Seconds the camera was watched for. */
  seconds: number;
  /** Null when there was too little to judge. */
  eyeContactPct: number | null;
  posturePct: number | null;
  smilePct: number | null;
  /** Share of the time spent settled, not shifting or rocking. Null too when it was measured before this existed. */
  stillPct: number | null;
  /** How the rest of the posture time was spent: sunk below the starting height, leaning over, or out to one side. */
  slouchPct: number;
  leanPct: number;
  offCentrePct: number;
  /** Share of the time no face could be found. */
  outOfViewPct: number;
  timeline: BodyPoint[];
};
export type BodyPoint = { atMs: number; eyeContact: number | null; posture: number | null };

export const MAX_TIMELINE = 20;
const MAX_MS = 2 * 60 * 60 * 1000;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : null;

/** Reads a report from the browser or the database. Null if it isn't one or nothing in it was measured. */
export function parseBody(v: unknown): BodyReport | null {
  if (!isObject(v)) return null;
  const pct = (x: unknown) => whole(x, 100);
  const report: BodyReport = {
    seconds: whole(v.seconds, MAX_MS / 1000) ?? 0,
    eyeContactPct: pct(v.eyeContactPct),
    posturePct: pct(v.posturePct),
    smilePct: pct(v.smilePct),
    stillPct: pct(v.stillPct),
    slouchPct: pct(v.slouchPct) ?? 0,
    leanPct: pct(v.leanPct) ?? 0,
    offCentrePct: pct(v.offCentrePct) ?? 0,
    outOfViewPct: pct(v.outOfViewPct) ?? 0,
    timeline: (Array.isArray(v.timeline) ? v.timeline : [])
      .filter(isObject)
      .slice(0, MAX_TIMELINE)
      .map((p) => ({ atMs: whole(p.atMs, MAX_MS) ?? 0, eyeContact: pct(p.eyeContact), posture: pct(p.posture) })),
  };
  return report.eyeContactPct === null && report.posturePct === null && report.smilePct === null ? null : report;
}
