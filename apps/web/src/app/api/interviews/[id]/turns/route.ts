import { getDb } from "@/lib/db";
import { parseTurns } from "@/lib/interview/persistence";
import { checkWriteAccess } from "../auth";

/** Appends transcript turns. Re-sending a turn with the same seq is ignored, so retries are safe. */
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/turns">) {
  const { id } = await ctx.params;
  const denied = checkWriteAccess(id, request);
  if (denied) return denied;
  const turns = parseTurns(await request.json().catch(() => null));
  if (!turns) return Response.json({ error: "invalid turns" }, { status: 400 });

  const db = getDb();
  const session = await db.interviewSession.findUnique({ where: { id }, select: { status: true } });
  if (!session) return Response.json({ error: "not found" }, { status: 404 });
  if (session.status !== "live") return Response.json({ error: "interview already ended" }, { status: 409 });

  const { count } = await db.turn.createMany({
    data: turns.map((t) => ({ sessionId: id, ...t })),
    skipDuplicates: true,
  });
  return Response.json({ saved: count });
}
