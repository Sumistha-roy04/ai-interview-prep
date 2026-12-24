/** How often one person may do something: `max` times in each stretch of `seconds`. */
export type Rule = { max: number; seconds: number };

const HOUR = 60 * 60;

/**
 * Generous for a person, tight for a script. Guests count by address, and a college shares one, so theirs leave room
 * for a few people.
 */
export const RULES = {
  /** Starting an interview that is saved. */
  interview: { max: 30, seconds: HOUR },
  /** Asking for an analysis: one or two model calls, unless it is already made. */
  analysis: { max: 30, seconds: HOUR },
  /** Uploading a resume, or filing one from the builder. */
  upload: { max: 20, seconds: HOUR },
  /** Reading, scoring or matching a resume, or writing questions: one model call each. */
  model: { max: 40, seconds: 24 * HOUR },
} satisfies Record<string, Rule>;

export type Action = keyof typeof RULES;
export type Count = { count: number; resetsAt: number };

const MAX_KEYS = 10_000;

/** Counts in this process only. Stands in when the database can't. */
export class MemoryCounter {
  private counts = new Map<string, Count>();

  constructor(private now: () => number = Date.now) {}

  hit(key: string, seconds: number): Count {
    const now = this.now();
    let c = this.counts.get(key);
    if (!c || c.resetsAt <= now) {
      if (this.counts.size >= MAX_KEYS) {
        for (const [k, v] of this.counts) if (v.resetsAt <= now) this.counts.delete(k);
        if (this.counts.size >= MAX_KEYS) this.counts.delete(this.counts.keys().next().value!);
      }
      c = { count: 0, resetsAt: now + seconds * 1000 };
      this.counts.set(key, c);
    }
    c.count++;
    return { ...c };
  }
}

/** Seconds to wait, or null when the action may go ahead. */
export function waitFor(c: Count, rule: Rule, now = Date.now()): number | null {
  return c.count <= rule.max ? null : Math.max(1, Math.ceil((c.resetsAt - now) / 1000));
}

/**
 * The visitor's address. Each proxy adds the address it saw to the end of X-Forwarded-For, and Next.js fills it in when
 * there is no proxy; anything before the last entry came from the visitor and could be made up.
 */
export function addressOf(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}

/** "a minute", "12 minutes" or "3 hours". */
export function waitText(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  if (minutes <= 1) return "a minute";
  return minutes < 90 ? `${minutes} minutes` : `${Math.round(minutes / 60)} hours`;
}
