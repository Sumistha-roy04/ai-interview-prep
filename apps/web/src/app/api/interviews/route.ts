import { getDb } from "@/lib/db";
import { parseConfig } from "@/lib/interview/modes";
import { isUuid, savingEnabled, sessionToken } from "@/lib/interview/persistence";
import { overLimit, tooMany } from "@/lib/limits/limit";
import { readJson } from "@/lib/read-json";
import { createClient } from "@/lib/supabase/server";

/** Starts a saved interview. Signed-in users own it; guests get an unowned session they can still write with the token. */
export async function POST(request: Request) {
  if (!savingEnabled()) return Response.json({ saving: false }, { status: 503 });
  const config = parseConfig(await readJson(request, 20_000));
  if (!config) return Response.json({ error: "invalid interview settings" }, { status: 400 });

  const db = getDb();
  let userId: string | null = null;
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  const wait = await overLimit("interview", user ? { userId: user.id } : { headers: request.headers });
  if (wait) return tooMany(wait);
  if (user?.email) {
    await db.user.upsert({ where: { id: user.id }, create: { id: user.id, email: user.email }, update: {} });
    userId = user.id;
  }

  let resumeId: string | null = null;
  if (config.resume) {
    // Only the resume's owner can start an interview from it.
    const resume =
      userId && isUuid(config.resume.id)
        ? await db.resume.findFirst({ where: { id: config.resume.id, userId }, select: { id: true } })
        : null;
    if (!resume) return Response.json({ error: "resume not found" }, { status: 404 });
    resumeId = resume.id;
  }

  const session = await db.interviewSession.create({
    data: {
      userId,
      resumeId,
      companyMode: config.company,
      roundType: config.round,
      difficulty: config.difficulty,
      persona: config.persona,
      language: config.language,
      avatarId: "mpfb",
      status: "live",
      startedAt: new Date(),
    },
    select: { id: true },
  });
  return Response.json(
    { saving: true, owned: userId !== null, id: session.id, token: sessionToken(session.id, process.env.INTERVIEW_TOKEN_SECRET!) },
    { status: 201 },
  );
}
