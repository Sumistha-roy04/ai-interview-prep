import { getDb } from "@/lib/db";
import { parseConfig } from "@/lib/interview/modes";
import { savingEnabled, sessionToken } from "@/lib/interview/persistence";
import { createClient } from "@/lib/supabase/server";

/** Starts a saved interview. Signed-in users own it; guests get an unowned session they can still write with the token. */
export async function POST(request: Request) {
  if (!savingEnabled()) return Response.json({ saving: false }, { status: 503 });
  const config = parseConfig(await request.json().catch(() => null));
  if (!config) return Response.json({ error: "invalid interview settings" }, { status: 400 });

  const db = getDb();
  let userId: string | null = null;
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (user?.email) {
    await db.user.upsert({ where: { id: user.id }, create: { id: user.id, email: user.email }, update: {} });
    userId = user.id;
  }

  const session = await db.interviewSession.create({
    data: {
      userId,
      companyMode: config.company,
      roundType: config.round,
      difficulty: config.difficulty,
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
