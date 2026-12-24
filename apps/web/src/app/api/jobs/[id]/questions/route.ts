import { loadMatch, requireJobAndResume } from "@/lib/jobs/store";
import { jobName } from "@/lib/jobs/types";
import { MAX_FORM_BYTES, readJson } from "@/lib/read-json";
import { asProfile, writeQuestions } from "@/lib/resume/store";

/** Writes a batch of questions for this job and resume. One model call. */
export async function POST(request: Request, ctx: RouteContext<"/api/jobs/[id]/questions">) {
  const body: unknown = await readJson(request, MAX_FORM_BYTES);
  const got = await requireJobAndResume((await ctx.params).id, body);
  if (got instanceof Response) return got;
  const difficulty = (body as { difficulty?: unknown }).difficulty;
  if (!Number.isInteger(difficulty) || Number(difficulty) < 1 || Number(difficulty) > 5) {
    return Response.json({ error: "Pick a difficulty." }, { status: 400 });
  }
  const { job, resume } = got;
  const match = await loadMatch(job.id, resume.id);
  if (!match) return Response.json({ error: "Match this job with your resume first." }, { status: 409 });
  return writeQuestions(resume, job.id, "/jd/questions", {
    profile: asProfile(resume.parsedJson),
    title: jobName(job).slice(0, 120),
    requirements: match.requirements,
    difficulty,
  });
}
