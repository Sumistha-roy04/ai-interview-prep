import "server-only";
import { cacheLife } from "next/cache";
import { BOARDS, parseOpenings, type Opening } from "./openings";

/** One board, shared by every student and refreshed every few hours. Throws on failure so an error is never cached. */
async function loadBoard(token: string, company: string): Promise<Opening[]> {
  "use cache";
  cacheLife("hours");
  const res = await fetch(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`job board ${token}: ${res.status}`);
  return parseOpenings(await res.json(), company);
}

export async function loadOpenings(): Promise<{ openings: Opening[]; checked: string[] }> {
  const results = await Promise.allSettled(BOARDS.map((b) => loadBoard(b.token, b.company)));
  return {
    openings: results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])),
    checked: BOARDS.filter((_, n) => results[n].status === "fulfilled").map((b) => b.company),
  };
}
