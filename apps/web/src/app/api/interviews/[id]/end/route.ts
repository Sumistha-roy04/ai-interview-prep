import { parseBody } from "@/lib/body/types";
import { BANK_ID } from "@/lib/interview/persistence";
import { getDb } from "@/lib/db";
import { readJson } from "@/lib/read-json";
import { parseVoice } from "@/lib/voice/delivery";
import { checkWriteAccess } from "../auth";

/** Marks the interview ended and records which bank questions were planned and what the camera and microphone measured. */
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/end">) {
  const { id } = await ctx.params;
  const denied = checkWriteAccess(id, request);
  if (denied) return denied;
  const body = ((await readJson(request, 100_000)) ?? {}) as { questionIds?: unknown; body?: unknown; voice?: unknown };
  const questionIds = Array.isArray(body.questionIds)
    ? body.questionIds.filter((q): q is string => typeof q === "string" && BANK_ID.test(q)).slice(0, 10)
    : [];

  const db = getDb();
  const { count } = await db.interviewSession.updateMany({
    where: { id, status: "live" },
    data: { status: "ended", endedAt: new Date(), questionIds },
  });
  const seen = parseBody(body.body);
  const voice = parseVoice(body.voice);
  if (count === 1 && (seen || voice)) {
    const analytics = {
      ...(seen ? { eyeContactPct: seen.eyeContactPct, postureScore: seen.posturePct, smilePct: seen.smilePct, bodyLanguage: seen } : {}),
      ...(voice ? { avgPauseMs: voice.avgPauseMs, voice } : {}),
    };
    await db.sessionAnalytics.upsert({ where: { sessionId: id }, create: { sessionId: id, ...analytics }, update: analytics });
  }
  return Response.json({ ended: count === 1 });
}
