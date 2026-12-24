/** What the voice service measured in one spoken turn (see services/voice/app/pauses.py). */
export type TurnSpeech = { pauses_ms: number[]; wait_ms: number | null };

/** How the candidate's voice came across over one interview. Pace and filler words are counted from the transcript. */
export type VoiceReport = {
  /** Silences of 0.6 seconds or more inside an answer. */
  pauses: number;
  avgPauseMs: number | null;
  longestPauseMs: number | null;
  /** The usual gap between the interviewer finishing and the candidate starting. */
  waitMs: number | null;
  /** How much the pitch moves around its usual level, in semitones. */
  toneSemitones: number | null;
};

/** Null when nothing was spoken, such as an interview with typed answers. */
export function voiceReport(turns: TurnSpeech[], toneSemitones: number | null): VoiceReport | null {
  if (!turns.length) return null;
  const pauses = turns.flatMap((t) => t.pauses_ms);
  const waits = turns.flatMap((t) => (t.wait_ms === null ? [] : [t.wait_ms])).sort((a, b) => a - b);
  return {
    pauses: pauses.length,
    avgPauseMs: pauses.length ? Math.round(pauses.reduce((a, b) => a + b, 0) / pauses.length) : null,
    longestPauseMs: pauses.length ? Math.max(...pauses) : null,
    waitMs: waits.length ? waits[Math.floor(waits.length / 2)] : null,
    toneSemitones: toneSemitones === null ? null : Math.round(toneSemitones * 10) / 10,
  };
}

const number = (v: unknown, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : null;

/** Reads a report from the browser or the database. */
export function parseVoice(v: unknown): VoiceReport | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const pauses = number(o.pauses, 10_000);
  if (pauses === null) return null;
  const ms = (x: unknown) => {
    const n = number(x, 600_000);
    return n === null ? null : Math.round(n);
  };
  return {
    pauses: Math.round(pauses),
    avgPauseMs: ms(o.avgPauseMs),
    longestPauseMs: ms(o.longestPauseMs),
    waitMs: ms(o.waitMs),
    toneSemitones: number(o.toneSemitones, 24),
  };
}

export function pauseNote({ pauses, avgPauseMs, longestPauseMs }: VoiceReport): string {
  if (!pauses) return "You kept going without a break. A short pause between points helps people follow";
  if (longestPauseMs! >= 2500) return `The longest was ${seconds(longestPauseMs!)}. Say what you're thinking about to fill a gap like that`;
  return `About ${seconds(avgPauseMs!)} each. Short pauses like these sound thoughtful`;
}

export function waitNote({ waitMs }: VoiceReport): string {
  if (waitMs === null) return "Not enough spoken answers to measure";
  if (waitMs < 700) return "Quick. Taking a breath first often makes a clearer answer";
  if (waitMs <= 4000) return "A natural beat to think";
  return "A long silence. “Let me think about that for a moment” covers it well";
}

/** The cut-offs are our own estimate: relaxed conversation usually moves by two to four semitones. */
export function tone({ toneSemitones: t }: VoiceReport): { label: string; note: string } {
  if (t === null) return { label: "–", note: "Not enough speech to measure" };
  if (t < 1.5) return { label: "Flat", note: "Your pitch hardly moved. Lean on the words that matter most" };
  if (t < 2.3) return { label: "Even", note: "Calm and steady. A little more rise and fall keeps people listening" };
  return { label: "Lively", note: "Your pitch rises and falls, which keeps people listening" };
}

export const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
