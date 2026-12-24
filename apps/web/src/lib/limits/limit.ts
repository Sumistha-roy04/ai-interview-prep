import "server-only";
import { createHmac } from "node:crypto";
import { getDb } from "@/lib/db";
import { addressOf, MemoryCounter, RULES, waitFor, waitText, type Action, type Count } from "./window";

const memory = new MemoryCounter();
let warned = false;

/** Counts one more in the database, which every server process shares. Expired rows start again from one. */
async function hitDatabase(key: string, seconds: number): Promise<Count> {
  const db = getDb();
  const [row] = await db.$queryRaw<{ count: number; resets_at: Date }[]>`
    INSERT INTO rate_limits AS r (key, count, resets_at) VALUES (${key}, 1, now() + make_interval(secs => ${seconds}::int))
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN r.resets_at <= now() THEN 1 ELSE r.count + 1 END,
      resets_at = CASE WHEN r.resets_at <= now() THEN EXCLUDED.resets_at ELSE r.resets_at END
    RETURNING count, resets_at`;
  // Now and then, clear out what has expired; there is no scheduled job to do it.
  if (Math.random() < 0.02) await db.$executeRaw`DELETE FROM rate_limits WHERE resets_at < now()`;
  return { count: row.count, resetsAt: row.resets_at.getTime() };
}

async function hit(key: string, seconds: number): Promise<Count> {
  if (process.env.DATABASE_URL) {
    try {
      return await hitDatabase(key, seconds);
    } catch (e) {
      // The table may not be there yet. A limit that can't be checked must not stop anyone from practising.
      if (!warned) console.error("counting requests in memory only:", (e as { code?: unknown }).code ?? e);
      warned = true;
    }
  }
  return memory.hit(key, seconds);
}

/** Scrambled, so the table holds no addresses or account ids. */
function keyFor(action: Action, who: string): string {
  const secret = process.env.INTERVIEW_TOKEN_SECRET ?? "interview-room";
  return `${action}:${createHmac("sha256", secret).update(who).digest("base64url").slice(0, 22)}`;
}

/** Counts this request against the person, or the address when nobody is signed in. Returns seconds to wait, or null. */
export async function overLimit(action: Action, who: { userId: string } | { headers: Headers }): Promise<number | null> {
  const rule = RULES[action];
  const id = "userId" in who ? `user:${who.userId}` : `address:${addressOf(who.headers)}`;
  return waitFor(await hit(keyFor(action, id), rule.seconds), rule);
}

export function tooMany(seconds: number): Response {
  return Response.json(
    { error: `You've done that a lot in a short time. Try again in about ${waitText(seconds)}.` },
    { status: 429, headers: { "Retry-After": String(seconds) } },
  );
}
