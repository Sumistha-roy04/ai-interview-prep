/**
 * Word timing helpers for TalkingHead's `speakAudio`.
 *
 * Real TTS providers (week 3) return exact word timestamps. Until then, and as a fallback
 * when a provider gives none, we spread the audio duration over the words, weighting each
 * word by its length and adding a pause after punctuation. TalkingHead turns words into
 * visemes itself, so roughly-right timings already give convincing lip-sync.
 */
export type WordTimings = { words: string[]; wtimes: number[]; wdurations: number[] };

const PAUSE_WEIGHT: Record<string, number> = { ",": 2, ";": 3, ":": 3, ".": 4, "!": 4, "?": 4, "।": 4 };
/** Average English speech is ~14 characters per second at a calm interviewer pace. */
export const MS_PER_CHAR = 70;

export function splitWords(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

export function estimateDurationMs(text: string): number {
  const chars = text.replace(/\s+/g, " ").trim().length;
  return Math.max(400, Math.round(chars * MS_PER_CHAR));
}

export function estimateWordTimings(text: string, totalMs = estimateDurationMs(text)): WordTimings {
  const words = splitWords(text);
  if (words.length === 0) return { words: [], wtimes: [], wdurations: [] };

  // Hindi vowel signs count as letters; the sign that joins two consonants (\u094d) is silent.
  const spoken = words.map((w) => Math.max(1, w.replace(/[^\p{L}\p{M}\p{N}']|\u094d/gu, "").length));
  const pauses = words.map((w) => PAUSE_WEIGHT[w.at(-1) ?? ""] ?? 0);
  const totalWeight = spoken.reduce((a, b) => a + b, 0) + pauses.reduce((a, b) => a + b, 0);
  const msPerUnit = totalMs / totalWeight;

  const wtimes: number[] = [];
  const wdurations: number[] = [];
  let t = 0;
  for (let i = 0; i < words.length; i++) {
    wtimes.push(Math.round(t));
    const d = spoken[i] * msPerUnit;
    wdurations.push(Math.round(d));
    t += d + pauses[i] * msPerUnit;
  }
  return { words, wtimes, wdurations };
}
