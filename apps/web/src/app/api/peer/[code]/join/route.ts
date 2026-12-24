import { iceServers } from "@/lib/peer/ice";
import { findRoom, requirePerson, takeSeat } from "@/lib/peer/store";
import { MAX_NAME } from "@/lib/peer/types";
import { MAX_FORM_BYTES, readJson } from "@/lib/read-json";
import { voiceService } from "@/lib/voice/service";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Takes a seat and returns a one-use ticket for the voice service. Called again whenever the connection drops. */
export async function POST(request: Request, ctx: RouteContext<"/api/peer/[code]/join">) {
  const person = await requirePerson();
  if (person instanceof Response) return person;
  const room = await findRoom((await ctx.params).code);
  if (!room) return fail("Room not found.", 404);
  if (room.session && room.session.status !== "live") return fail("This interview is over.", 410);
  const body = (await readJson(request, MAX_FORM_BYTES)) as { name?: unknown } | null;
  const name = typeof body?.name === "string" ? body.name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME) : "";
  if (!name) return fail("Enter your name.", 400);

  const role = await takeSeat(room, person, name);
  if (!role) return fail("Someone else has already taken this seat.", 409);
  const res = await voiceService("/peer/tickets", {
    room: room.code, role, name, round: room.roundType, company: room.companyMode, difficulty: room.difficulty, language: room.language,
    // Only used if the voice service was restarted in the middle of the interview.
    saved_turns: room.session?._count.turns ?? 0,
    elapsed_ms: room.session?.startedAt ? Math.max(0, Date.now() - room.session.startedAt.getTime()) : null,
  }, 10_000).catch(() => null);
  if (!res?.ok) return fail("The interview service isn't running. Start it and try again.", 503);
  const { ticket } = (await res.json()) as { ticket: string };
  return Response.json({ ticket, role, iceServers: iceServers() });
}
