import type { BodyPoint, BodyReport } from "./types";

export function eyeContactNote({ eyeContactPct: v }: BodyReport): string {
  if (v === null) return "Too little to go on. Time spent typing or coding isn't counted";
  if (v >= 70) return "Steady. Glancing away to think is fine";
  if (v >= 45) return "Look back at the interviewer as you finish each point";
  return "You looked away a lot. Put the interview window right under your camera";
}

export function postureNote({ posturePct: v, slouchPct, leanPct, offCentrePct }: BodyReport): string {
  if (v === null) return "Your shoulders weren't in the picture. Sit back a little";
  if (v >= 85) return "Upright and level nearly all the way through";
  const [, advice] = [
    [slouchPct, `You sank down ${slouchPct}% of the time. Sit back into the chair`] as const,
    [leanPct, `You leaned to one side ${leanPct}% of the time. Rest both arms on the desk`] as const,
    [offCentrePct, `You were off to one side ${offCentrePct}% of the time. Centre yourself in the picture`] as const,
  ].reduce((worst, next) => (next[0] > worst[0] ? next : worst));
  return advice;
}

export function smileNote({ smilePct: v }: BodyReport): string {
  if (v === null) return "Too little to go on";
  if (v < 5) return "Try one when you say hello and when you say goodbye";
  if (v <= 50) return "Natural. Nobody smiles all the way through an interview";
  return "Warm. Let it rest when the topic is serious";
}

export function stillNote({ stillPct: v }: BodyReport): string {
  if (v === null) return "Too little to go on";
  if (v >= 90) return "Settled. Moving a little as you talk is natural";
  if (v >= 75) return "You shifted now and then. Put both feet flat on the floor";
  return "You moved around a lot. Rest your forearms on the desk and let your hands do the talking";
}

/** The stretch with clearly less eye contact than the rest, if there was one. */
export function lowPoint({ eyeContactPct, timeline }: BodyReport): BodyPoint | null {
  const known = timeline.filter((p) => p.eyeContact !== null);
  if (eyeContactPct === null || known.length < 3) return null;
  const low = known.reduce((a, b) => (b.eyeContact! < a.eyeContact! ? b : a));
  return low.eyeContact! <= eyeContactPct - 20 ? low : null;
}
