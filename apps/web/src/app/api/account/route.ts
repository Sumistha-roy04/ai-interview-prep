import { getDb } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { needsMigration } from "@/lib/peer/store";
import { RECORDINGS_BUCKET } from "@/lib/replay/types";
import { requireOwner } from "@/lib/resume/store";
import { createClient } from "@/lib/supabase/server";

const PAGE = 100;
const MAX_PAGES = 100;

/**
 * Deletes everything saved about the signed-in person: recordings, interviews, reports, resumes, jobs, plans.
 * Recordings go first, because once the rows are gone nothing would point to a video that failed to delete.
 */
export async function DELETE() {
  const owner = await requireOwner();
  if (owner instanceof Response) return owner;
  const storage = (await createClient())?.storage.from(RECORDINGS_BUCKET);
  // By folder rather than by interview, so a video whose upload was never linked to one goes too.
  for (let page = 0; storage && page < MAX_PAGES; page++) {
    const { data, error } = await storage.list(owner.id, { limit: PAGE });
    if (error) {
      // No bucket means there was never a recording.
      if (/bucket not found/i.test(error.message)) break;
      return failed(error.message);
    }
    if (!data.length) break;
    const removed = await storage.remove(data.map((f) => `${owner.id}/${f.name}`));
    if (removed.error || !removed.data?.length) return failed(removed.error?.message ?? "nothing was removed");
  }
  await leavePeerRooms(owner.id);
  await getDb().user.deleteMany({ where: { id: owner.id } }); // everything else hangs off this row and goes with it
  return new Response(null, { status: 204 });
}

/** Rooms someone else made stay theirs, without this person's name or anything written about how they did. */
async function leavePeerRooms(guestId: string) {
  const about = { notes: Prisma.DbNull, scorecard: Prisma.DbNull, privateNotes: null };
  try {
    await getDb().peerRoom.updateMany({ where: { guestId, hostRole: "interviewer" }, data: about });
    await getDb().peerRoom.updateMany({ where: { guestId }, data: { guestName: null } });
  } catch (e) {
    if (!needsMigration(e)) throw e; // without the update there are no rooms
  }
}

function failed(why: string): Response {
  console.error("deleting recordings failed:", why);
  return Response.json({ error: "Your recordings couldn't be deleted, so nothing else was. Try again." }, { status: 502 });
}
