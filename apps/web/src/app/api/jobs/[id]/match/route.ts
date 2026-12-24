import { getDb } from "@/lib/db";
import { loadMatch, requireJobAndResume } from "@/lib/jobs/store";
import { parseRequirements } from "@/lib/jobs/types";
import { MAX_FORM_BYTES, readJson } from "@/lib/read-json";
import { redactContacts } from "@/lib/resume/extract";
import { askModel, asProfile } from "@/lib/resume/store";

type Matched = { is_job: boolean; title: string; company: string; requirements: unknown; fit: number };

/** Compares the job with one resume. Done once per pair: asking again costs no model call. */
export async function POST(request: Request, ctx: RouteContext<"/api/jobs/[id]/match">) {
  const got = await requireJobAndResume((await ctx.params).id, await readJson(request, MAX_FORM_BYTES));
  if (got instanceof Response) return got;
  const { job, resume } = got;
  const profile = asProfile(resume.parsedJson);
  if (!profile) return Response.json({ error: "This resume hasn't been read yet. Open it under Resume first." }, { status: 409 });
  if (await loadMatch(job.id, resume.id)) return Response.json({ ok: true });

  const matched = await askModel<Matched>(job.userId, "/jd/match", { profile, text: redactContacts(job.rawText) });
  if (matched instanceof Response) return matched;
  if (!matched.is_job) {
    return Response.json({ error: "This doesn't look like a job description. Delete it and paste another." }, { status: 422 });
  }
  const requirements = parseRequirements(matched.requirements);
  const data = {
    fitScore: Math.min(100, Math.max(0, Math.round(matched.fit))),
    requirements,
    missingSkills: requirements.filter((r) => r.status === "missing").map((r) => r.name),
  };
  const db = getDb();
  await db.$transaction([
    db.jdMatch.upsert({
      where: { resumeId_jdId: { resumeId: resume.id, jdId: job.id } },
      create: { resumeId: resume.id, jdId: job.id, ...data },
      update: data,
    }),
    db.jobDescription.updateMany({
      where: { id: job.id, userId: job.userId },
      data: { title: job.title ?? (matched.title || null), company: job.company ?? (matched.company || null) },
    }),
  ]);
  return Response.json({ ok: true });
}
