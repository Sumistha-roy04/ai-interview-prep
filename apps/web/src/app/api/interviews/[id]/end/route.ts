import { BANK_ID } from "@/lib/interview/persistence";
import { getDb } from "@/lib/db";
import { checkWriteAccess } from "../auth";


/** Marks the interview ended and records which bank questions were planned. */
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/end">) {
  const { id } = await ctx.params;
  const denied = checkWriteAccess(id, request);
  if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as { questionIds?: unknown };
  const questionIds = Array.isArray(body.questionIds)
    ? body.questionIds.filter((q): q is string => typeof q === "string" && BANK_ID.test(q)).slice(0, 10)
    : [];

  const { count } = await getDb().interviewSession.updateMany({
    where: { id, status: "live" },
    data: { status: "ended", endedAt: new Date(), questionIds },
  });
  return Response.json({ ended: count === 1 });
}
