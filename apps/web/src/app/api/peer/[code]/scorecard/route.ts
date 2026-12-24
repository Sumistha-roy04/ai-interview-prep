import { getDb } from "@/lib/db";
import { requireSeat } from "@/lib/peer/store";
import { MAX_PRIVATE_NOTES, parseScorecard } from "@/lib/peer/types";
import { MAX_FORM_BYTES, readJson } from "@/lib/read-json";

/** The interviewer's rating, which the candidate sees, and private notes, which they don't. Can be changed later. */
export async function PUT(request: Request, ctx: RouteContext<"/api/peer/[code]/scorecard">) {
  const seat = await requireSeat((await ctx.params).code);
  if (seat instanceof Response) return seat;
  if (seat.role !== "interviewer") return Response.json({ error: "Only the interviewer can do this." }, { status: 403 });
  if (!seat.room.sessionId) return Response.json({ error: "This interview hasn't started yet." }, { status: 409 });
  const body = (await readJson(request, MAX_FORM_BYTES)) as { scorecard?: unknown; privateNotes?: unknown } | null;
  const scorecard = parseScorecard(body?.scorecard);
  if (!scorecard) return Response.json({ error: "Rate every point and pick a decision." }, { status: 400 });
  const privateNotes = typeof body?.privateNotes === "string" ? body.privateNotes.slice(0, MAX_PRIVATE_NOTES) : undefined;
  await getDb().peerRoom.update({ where: { id: seat.room.id }, data: { scorecard, privateNotes }, select: { id: true } });
  return Response.json({ saved: true });
}
