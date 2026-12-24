import { parseConfig } from "@/lib/interview/modes";
import { BANK_ID, MAX_SEQ, MAX_TURNS_PER_REQUEST, parseTurns, type TurnInput } from "@/lib/interview/persistence";
import { overLimit } from "@/lib/limits/limit";
import { MAX_TURNS_BYTES, readJson } from "@/lib/read-json";
import { evaluateInterview, evaluationResponse } from "@/lib/report/evaluate";

export const maxDuration = 180;

/** Scores an interview that wasn't saved (no database, or saving failed). Nothing is stored. */
export async function POST(request: Request) {
  const body = (await readJson(request, MAX_TURNS_BYTES)) as { config?: unknown; questionIds?: unknown; turns?: unknown } | null;
  const config = parseConfig(body?.config);
  const turns = parseAllTurns(body?.turns);
  if (!config || !turns) return Response.json({ error: "invalid interview" }, { status: 400 });
  const wait = await overLimit("analysis", { headers: request.headers });
  if (wait) return evaluationResponse({ ok: false, error: "quota", retryAfterS: wait });
  const questionIds = Array.isArray(body?.questionIds)
    ? body.questionIds.filter((q): q is string => typeof q === "string" && BANK_ID.test(q))
    : [];
  return evaluationResponse(await evaluateInterview({ ...config, questionIds, turns }));
}

function parseAllTurns(raw: unknown): TurnInput[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_SEQ) return null;
  const out: TurnInput[] = [];
  for (let i = 0; i < raw.length; i += MAX_TURNS_PER_REQUEST) {
    const batch = parseTurns({ turns: raw.slice(i, i + MAX_TURNS_PER_REQUEST) });
    if (!batch) return null;
    out.push(...batch);
  }
  return out;
}
