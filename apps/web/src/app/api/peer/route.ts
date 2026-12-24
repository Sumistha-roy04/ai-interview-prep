import { getDb } from "@/lib/db";
import { overLimit, tooMany } from "@/lib/limits/limit";
import { parseConfig } from "@/lib/interview/modes";
import { createRoom, MAX_ROOMS_PER_PERSON, MIGRATION_MESSAGE, needsMigration, requirePerson } from "@/lib/peer/store";
import { isPeerRole } from "@/lib/peer/types";
import { MAX_FORM_BYTES, readJson } from "@/lib/read-json";

/** Makes a room and its invite code. The other person takes the other seat. */
export async function POST(request: Request) {
  const person = await requirePerson();
  if (person instanceof Response) return person;
  const body = (await readJson(request, MAX_FORM_BYTES)) as { role?: unknown } | null;
  const config = parseConfig(body);
  if (!config || config.resume || !isPeerRole(body?.role)) return Response.json({ error: "Choose a role and a round." }, { status: 400 });
  const wait = await overLimit("interview", { userId: person.id });
  if (wait) return tooMany(wait);
  try {
    if ((await getDb().peerRoom.count({ where: { hostId: person.id } })) >= MAX_ROOMS_PER_PERSON) {
      return Response.json({ error: `You've made ${MAX_ROOMS_PER_PERSON} rooms, which is the most an account can have.` }, { status: 409 });
    }
    return Response.json(await createRoom(person, body.role, config), { status: 201 });
  } catch (e) {
    if (needsMigration(e)) return Response.json({ error: MIGRATION_MESSAGE }, { status: 503 });
    throw e;
  }
}
