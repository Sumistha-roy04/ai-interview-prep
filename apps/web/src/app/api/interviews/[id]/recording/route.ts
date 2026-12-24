import { getDb } from "@/lib/db";
import { isUuid, savingEnabled } from "@/lib/interview/persistence";
import { MAX_FORM_BYTES, readJson } from "@/lib/read-json";
import { RECORDINGS_BUCKET, isRecordingExt, recordingPath } from "@/lib/replay/types";
import { createClient } from "@/lib/supabase/server";

const MAX_OFFSET_MS = 2 * 60 * 60 * 1000;

/** The caller's own interview, with the client that acts as them. Anyone else's looks like it doesn't exist. */
async function requireOwn(id: string) {
  const supabase = savingEnabled() ? await createClient() : null;
  if (!supabase) return Response.json({ error: "Recordings aren't set up." }, { status: 503 });
  const { data } = await supabase.auth.getUser();
  if (!data.user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const session = isUuid(id)
    ? await getDb().interviewSession.findFirst({ where: { id, userId: data.user.id }, select: { id: true, recordingPath: true } })
    : null;
  if (!session) return Response.json({ error: "Interview not found." }, { status: 404 });
  return { supabase, session, userId: data.user.id };
}

/** Links an uploaded recording to its interview. The path is worked out here, never taken from the browser. */
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/recording">) {
  const own = await requireOwn((await ctx.params).id);
  if (own instanceof Response) return own;
  const { ext, offsetMs } = ((await readJson(request, MAX_FORM_BYTES)) ?? {}) as Record<string, unknown>;
  if (!isRecordingExt(ext) || typeof offsetMs !== "number" || !Number.isInteger(offsetMs) || offsetMs < 0 || offsetMs > MAX_OFFSET_MS) {
    return Response.json({ error: "Invalid recording." }, { status: 400 });
  }
  await getDb().interviewSession.updateMany({
    where: { id: own.session.id, userId: own.userId },
    data: { recordingPath: recordingPath(own.userId, own.session.id, ext), recordingOffsetMs: offsetMs },
  });
  return Response.json({ ok: true });
}

/** Deletes the video. The transcript and the analysis stay. */
export async function DELETE(_request: Request, ctx: RouteContext<"/api/interviews/[id]/recording">) {
  const own = await requireOwn((await ctx.params).id);
  if (own instanceof Response) return own;
  if (own.session.recordingPath) {
    const { error } = await own.supabase.storage.from(RECORDINGS_BUCKET).remove([own.session.recordingPath]);
    if (error) {
      console.error("deleting a recording failed:", error.message);
      return Response.json({ error: "The recording couldn't be deleted. Try again." }, { status: 502 });
    }
    await getDb().interviewSession.updateMany({
      where: { id: own.session.id, userId: own.userId },
      data: { recordingPath: null, recordingOffsetMs: null },
    });
  }
  return new Response(null, { status: 204 });
}
