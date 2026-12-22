import { getDb } from "@/lib/db";
import { askVoice, asProfile, listQuestions, MAX_QUESTIONS_PER_RESUME, newBankId, requireResume } from "@/lib/resume/store";
import { isFocus } from "@/lib/resume/types";

type Generated = {
  kind: string;
  topic: string;
  difficulty: number;
  prompt: string;
  claim: string;
  concern: string | null;
  verify: string[];
  strong_answer: string[];
  follow_ups: string[];
};

/** Writes another batch of questions from the resume. One model call. */
export async function POST(request: Request, ctx: RouteContext<"/api/resumes/[id]/questions">) {
  const resume = await requireResume((await ctx.params).id);
  if (resume instanceof Response) return resume;
  const { focus, difficulty } = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (!isFocus(focus) || !Number.isInteger(difficulty) || Number(difficulty) < 1 || Number(difficulty) > 5) {
    return Response.json({ error: "Pick a focus and a difficulty." }, { status: 400 });
  }
  const profile = asProfile(resume.parsedJson);
  if (!profile) return Response.json({ error: "Read the resume first." }, { status: 409 });

  const db = getDb();
  const existing = await db.resumeQuestion.findMany({
    where: { resumeId: resume.id },
    orderBy: { createdAt: "asc" },
    select: { prompt: true },
  });
  if (existing.length >= MAX_QUESTIONS_PER_RESUME) {
    return Response.json({ error: "This resume has plenty of questions already. Practise those first." }, { status: 409 });
  }
  const got = await askVoice<{ questions: Generated[] }>("/resume/questions", {
    profile,
    focus,
    difficulty,
    avoid: existing.map((q) => q.prompt),
  });
  if (got instanceof Response) return got;
  await db.resumeQuestion.createMany({
    data: got.questions.map(({ strong_answer, follow_ups, ...q }) => ({
      ...q,
      bankId: newBankId(),
      resumeId: resume.id,
      strongAnswer: strong_answer,
      followUps: follow_ups,
    })),
  });
  return Response.json({ questions: await listQuestions(resume.id), added: got.questions.length }, { status: 201 });
}
