import { getDb } from "@/lib/db";
import { isCompanyMode } from "@/lib/interview/modes";
import { jobName } from "@/lib/jobs/types";
import { MAX_FORM_BYTES, readJson } from "@/lib/read-json";
import { askVoice, asProfile, requireResume } from "@/lib/resume/store";
import { MAX_INTERVIEW_QUESTIONS } from "@/lib/resume/types";

/** Hands the chosen questions to the voice service and returns the id the browser joins the interview with. */
export async function POST(request: Request, ctx: RouteContext<"/api/resumes/[id]/plan">) {
  const resume = await requireResume((await ctx.params).id);
  if (resume instanceof Response) return resume;
  const { questionIds, company, difficulty } = ((await readJson(request, MAX_FORM_BYTES)) ?? {}) as Record<string, unknown>;
  const ids = Array.isArray(questionIds) ? [...new Set(questionIds.filter((q): q is string => typeof q === "string"))] : [];
  if (!ids.length || ids.length > MAX_INTERVIEW_QUESTIONS) {
    return Response.json({ error: `Pick 1 to ${MAX_INTERVIEW_QUESTIONS} questions.` }, { status: 400 });
  }
  if (!isCompanyMode(company) || !Number.isInteger(difficulty) || Number(difficulty) < 1 || Number(difficulty) > 5) {
    return Response.json({ error: "Invalid interview settings." }, { status: 400 });
  }
  const profile = asProfile(resume.parsedJson);
  const rows = await getDb().resumeQuestion.findMany({ where: { resumeId: resume.id, bankId: { in: ids } }, include: { jd: true } });
  if (!profile || rows.length !== ids.length) {
    return Response.json({ error: "Those questions aren't available any more. Pick them again." }, { status: 404 });
  }

  const jd = rows.every((q) => q.jdId === rows[0].jdId) ? rows[0].jd : null;
  const got = await askVoice<{ plan_id: string }>("/plans", {
    company,
    difficulty,
    profile,
    job: jd ? jobName(jd).slice(0, 200) : "",
    // Easier first, like a real interview warming up.
    questions: rows
      .sort((a, b) => a.difficulty - b.difficulty || ids.indexOf(a.bankId) - ids.indexOf(b.bankId))
      .map((q) => ({
        id: q.bankId,
        topic: q.topic,
        difficulty: q.difficulty,
        prompt: q.prompt,
        about: q.kind === "job" ? "job" : "resume",
        claim: q.claim,
        concern: q.concern,
        verify: q.verify,
        strong_answer: q.strongAnswer,
        follow_ups: q.followUps,
      })),
  });
  return got instanceof Response ? got : Response.json({ planId: got.plan_id });
}
