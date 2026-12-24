/** What code can tell about a bullet point on its own. Shared by the resume score and the builder's live tips. */
export type LineCheck = { number: boolean; verb: "strong" | "weak" | "none"; words: number; length: "short" | "good" | "long"; blank: boolean };

const WEAK = new Set(
  "worked helped assisted responsible involved participated tasked handled used learned learnt studied did made was were part supported contributed tried utilised utilized".split(" "),
);
// Verbs whose past tense doesn't end in -ed.
const IRREGULAR = new Set(
  "built led wrote ran cut drove won grew made taught set sped brought took kept found rebuilt rewrote oversaw began chose shrank split spun beat got put sent sold spoke held dealt".split(" "),
);
const NOT_VERBS = new Set("need seed speed feed embed hundred red bed".split(" "));

export const MIN_WORDS = 8;
export const MAX_WORDS = 30;
export const BLANK = /\[[^\[\]]{1,80}\]/;

export function checkLine(text: string): LineCheck {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const first = (words[0] ?? "").toLowerCase().replace(/[^a-z-]/g, "");
  // The model's blanks, years and version-like names (OAuth2, p95) aren't results.
  const figures = text.replace(new RegExp(BLANK, "g"), " ").match(/(?<![\w.])[₹$€£]?\d+(?:[.,]\d+)*(?=[%+xk]?(?:\W|$|[a-z]))/gi) ?? [];
  return {
    number: figures.some((n) => !/^(?:19|20)\d\d$/.test(n)),
    verb: WEAK.has(first) ? "weak" : IRREGULAR.has(first) || (/ed$/.test(first) && !NOT_VERBS.has(first)) ? "strong" : "none",
    words: words.length,
    length: words.length < MIN_WORDS ? "short" : words.length > MAX_WORDS ? "long" : "good",
    blank: BLANK.test(text),
  };
}

/** The most useful thing to say about a line, or null when it's fine. */
export function lineTip(text: string): string | null {
  if (!text.trim()) return null;
  const c = checkLine(text);
  if (c.blank) return "Fill in the part in [square brackets].";
  if (c.verb === "weak") return "Start with what you did, such as Built, Designed or Fixed.";
  if (c.length === "long") return `${c.words} words. Keep it under ${MAX_WORDS}, or split it in two.`;
  if (c.length === "short") return "Short. Say how you did it, or what came of it.";
  if (c.verb === "none") return "Start with a past-tense verb, such as Built or Reduced.";
  if (!c.number) return "Add a number if you have one: users, time saved, size.";
  return null;
}
