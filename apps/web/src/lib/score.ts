export type ScoreTone = "good" | "warn" | "bad";

/** One scale for every score in the app, so 7/10 and 70/100 always read the same. */
export function scoreTone(value: number, max = 100): ScoreTone {
  const pct = (value / max) * 100;
  return pct >= 75 ? "good" : pct >= 50 ? "warn" : "bad";
}

export function scoreWord(value: number, max = 100): string {
  return { good: "Strong", warn: "Getting there", bad: "Needs work" }[scoreTone(value, max)];
}
