import { MAX_FORM_BYTES, readJson } from "@/lib/read-json";
import { asProfile, requireResume, writeQuestions } from "@/lib/resume/store";
import { isFocus } from "@/lib/resume/types";

/** Writes another batch of questions from the resume. One model call. */
export async function POST(request: Request, ctx: RouteContext<"/api/resumes/[id]/questions">) {
  const resume = await requireResume((await ctx.params).id);
  if (resume instanceof Response) return resume;
  const { focus, difficulty } = ((await readJson(request, MAX_FORM_BYTES)) ?? {}) as Record<string, unknown>;
  if (!isFocus(focus) || !Number.isInteger(difficulty) || Number(difficulty) < 1 || Number(difficulty) > 5) {
    return Response.json({ error: "Pick a focus and a difficulty." }, { status: 400 });
  }
  const profile = asProfile(resume.parsedJson);
  if (!profile) return Response.json({ error: "Read the resume first." }, { status: 409 });
  return writeQuestions(resume, null, "/resume/questions", { profile, focus, difficulty });
}
