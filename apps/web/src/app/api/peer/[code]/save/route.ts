import { requireSeat, saveInterview } from "@/lib/peer/store";

export const maxDuration = 60;

/** Copies the transcript so far into the candidate's saved interview. Either of the two may ask. */
export async function POST(_request: Request, ctx: RouteContext<"/api/peer/[code]/save">) {
  const seat = await requireSeat((await ctx.params).code);
  if (seat instanceof Response) return seat;
  const saved = await saveInterview(seat.room);
  if (saved instanceof Response) return saved;
  // The analysis belongs to the candidate, so only they get the way to it.
  return Response.json({ ended: saved.ended, sessionId: seat.role === "candidate" ? saved.sessionId : null });
}
