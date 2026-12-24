import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { parseFixes, parseLines, scoreResume } from "@/lib/resume/review";
import { askModel, asProfile, requireResume } from "@/lib/resume/store";

/** Scores the resume and rewrites its weak lines. Done once: a resume never changes, so asking again costs no model call. */
export async function POST(_request: Request, ctx: RouteContext<"/api/resumes/[id]/review">) {
  const resume = await requireResume((await ctx.params).id);
  if (resume instanceof Response) return resume;
  const profile = asProfile(resume.parsedJson);
  if (!profile) return Response.json({ error: "This resume hasn't been read yet. Open it under Resume first." }, { status: 409 });
  if (!profile.projects.some((p) => p.points.length) && !profile.experience.some((e) => e.points.length) && !profile.achievements.length) {
    return Response.json({ error: "No bullet points were found under your projects or experience, so there's nothing to score yet." }, { status: 422 });
  }
  const db = getDb();
  if (await db.resumeReview.count({ where: { resumeId: resume.id } })) return Response.json({ ok: true });

  const got = await askModel<{ bullets: unknown; fixes: unknown; model: string }>(resume.userId, "/resume/review", { profile });
  if (got instanceof Response) return got;
  const lines = parseLines(got.bullets);
  const { overall, criteria, sections } = scoreResume(profile, lines);
  await db.resumeReview.create({
    data: {
      resumeId: resume.id,
      overallScore: overall,
      sectionScores: { criteria, sections } as Prisma.InputJsonValue,
      suggestions: parseFixes(got.fixes) as unknown as Prisma.InputJsonValue,
      rewrittenBullets: lines as unknown as Prisma.InputJsonValue,
      model: got.model,
    },
  });
  return Response.json({ ok: true });
}
