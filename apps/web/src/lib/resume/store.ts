import "server-only";
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { isUuid } from "@/lib/interview/persistence";
import { jobName } from "@/lib/jobs/types";
import { overLimit, tooMany } from "@/lib/limits/limit";
import { waitText } from "@/lib/limits/window";
import { strings } from "@/lib/report/types";
import { createClient } from "@/lib/supabase/server";
import { voiceService } from "@/lib/voice/service";
import { MAX_INTERVIEW_QUESTIONS, type QuestionView, type ResumeProfile } from "./types";

export const MAX_QUESTIONS = 60; // per resume, and per job matched with a resume

const json = (error: string, status: number, headers?: HeadersInit) => Response.json({ error }, { status, headers });

/** The signed-in user, or a response saying why there isn't one. Every resume route starts here. */
export async function requireOwner(): Promise<{ id: string; email: string } | Response> {
  if (!process.env.DATABASE_URL) return json("Resumes need the database, which isn't set up yet.", 503);
  const supabase = await createClient();
  if (!supabase) return json("Resumes need sign-in, which isn't set up yet.", 503);
  const { data } = await supabase.auth.getUser();
  if (!data.user?.email) return json("Sign in first.", 401);
  return { id: data.user.id, email: data.user.email };
}

/** Loads a resume only if it belongs to the caller. Someone else's looks the same as one that doesn't exist. */
export async function requireResume(id: string) {
  const owner = await requireOwner();
  if (owner instanceof Response) return owner;
  const resume = isUuid(id)
    ? await getDb().resume.findFirst({
        where: { id, userId: owner.id },
        select: { id: true, userId: true, fileName: true, parsedText: true, parsedJson: true },
      })
    : null;
  return resume ?? json("Resume not found.", 404);
}

/** The resume and chosen questions for the interview room, or null if any of them isn't the caller's. */
export async function resumeForInterview(id: string, questionIds: string[]) {
  const resume = await requireResume(id);
  if (resume instanceof Response || !questionIds.length || questionIds.length > MAX_INTERVIEW_QUESTIONS) return null;
  const rows = await getDb().resumeQuestion.findMany({
    where: { resumeId: resume.id, bankId: { in: questionIds } },
    select: { bankId: true, jd: { select: { title: true, company: true } } },
  });
  if (!rows.length) return null;
  const jd = rows.find((r) => r.jd)?.jd;
  return { id: resume.id, fileName: resume.fileName, questionIds: rows.map((r) => r.bankId), ...(jd ? { job: jobName(jd) } : {}) };
}

/** Calls the voice service and turns its failures into something the person can act on. */
export async function askVoice<T>(path: string, body: unknown): Promise<T | Response> {
  let res: Response;
  try {
    res = await voiceService(path, body);
  } catch {
    return json("The interview service isn't running. Start it and try again.", 503);
  }
  if (res.ok) return (await res.json()) as T;
  if (res.status === 429) {
    const seconds = Number(res.headers.get("retry-after")) || 60;
    return json(`The free AI limit is used up for now. Try again in about ${waitText(seconds)}.`, 429, { "Retry-After": String(seconds) });
  }
  if (res.status === 503) return json("The interview service has no AI key yet. Add GROQ_API_KEY to services/voice/.env.", 503);
  console.error(`voice service ${path} failed: ${res.status}`);
  return json("The AI couldn't do that this time. Try again.", 502);
}

/** The same for work that costs a model call, which each person gets a daily share of. */
export async function askModel<T>(userId: string, path: string, body: unknown): Promise<T | Response> {
  const wait = await overLimit("model", { userId });
  return wait ? tooMany(wait) : askVoice<T>(path, body);
}

const newBankId = () => `rs-${randomBytes(8).toString("hex")}`;

export const asProfile = (v: unknown): ResumeProfile | null => (v ? (v as ResumeProfile) : null);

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

/** Asks the voice service for another batch, stores it, and replies with every question there is now. */
export async function writeQuestions(
  { id: resumeId, userId }: { id: string; userId: string },
  jdId: string | null,
  path: string,
  ask: object,
): Promise<Response> {
  const db = getDb();
  const existing = await db.resumeQuestion.findMany({
    where: { resumeId, jdId },
    orderBy: { createdAt: "asc" },
    select: { prompt: true },
  });
  if (existing.length >= MAX_QUESTIONS) return json("There are plenty of questions here already. Practise those first.", 409);
  const got = await askModel<{ questions: Generated[] }>(userId, path, { ...ask, avoid: existing.map((q) => q.prompt) });
  if (got instanceof Response) return got;
  await db.resumeQuestion.createMany({
    data: got.questions.map(({ strong_answer, follow_ups, ...q }) => ({
      ...q,
      bankId: newBankId(),
      resumeId,
      jdId,
      strongAnswer: strong_answer,
      followUps: follow_ups,
    })),
  });
  return Response.json({ questions: await listQuestions(resumeId, jdId), added: got.questions.length }, { status: 201 });
}

/** Questions from a resume, or for one job matched with it, newest batch first, with the latest scored answer to each. */
export async function listQuestions(resumeId: string, jdId: string | null = null): Promise<QuestionView[]> {
  const rows = await getDb().resumeQuestion.findMany({
    where: { resumeId, jdId },
    orderBy: [{ createdAt: "desc" }, { difficulty: "asc" }, { id: "asc" }],
    include: {
      turns: {
        where: { score: { isNot: null } },
        orderBy: { session: { createdAt: "desc" } },
        select: { sessionId: true, score: { select: { overall: true, details: true } } },
      },
    },
  });
  return rows.map((q) => {
    const latest = q.turns.filter((t) => t.sessionId === q.turns[0].sessionId).flatMap((t) => t.score ?? []);
    return {
      id: q.bankId,
      kind: q.kind,
      topic: q.topic,
      difficulty: q.difficulty,
      prompt: q.prompt,
      claim: q.claim,
      concern: q.concern,
      result: latest.length
        ? {
            sessionId: q.turns[0].sessionId,
            score: Math.round(latest.reduce((n, s) => n + s.overall, 0) / latest.length),
            // The weakest answers have the most to fix.
            suggestions: [
              ...new Set(
                latest
                  .sort((a, b) => a.overall - b.overall)
                  .flatMap((s) => strings((s.details as { suggestions?: unknown } | null)?.suggestions)),
              ),
            ].slice(0, 3),
            strongAnswer: q.strongAnswer,
          }
        : null,
    };
  });
}
