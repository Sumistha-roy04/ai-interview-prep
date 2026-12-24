import { isLanguage } from "@/lib/interview/modes";
import { overLimit, tooMany } from "@/lib/limits/limit";
import { createRoom, requireSeat } from "@/lib/peer/store";
import { otherRole } from "@/lib/peer/types";

/** A new room for the same two people with the roles swapped. */
export async function POST(_request: Request, ctx: RouteContext<"/api/peer/[code]/again">) {
  const seat = await requireSeat((await ctx.params).code);
  if (seat instanceof Response) return seat;
  const { person, room, role } = seat;
  const wait = await overLimit("interview", { userId: person.id });
  if (wait) return tooMany(wait);
  const partner = room.hostId === person.id ? room.guestId : room.hostId;
  const config = { company: room.companyMode, round: room.roundType, difficulty: room.difficulty, language: isLanguage(room.language) ? room.language : "en" };
  return Response.json(await createRoom(person, otherRole(role), config, partner), { status: 201 });
}
