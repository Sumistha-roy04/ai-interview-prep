import "server-only";
import { getDb } from "@/lib/db";

/** What the evaluation needs to know about a question written from a resume. */
export type ResumeQuestionContext = {
  id: string;
  prompt: string;
  topic: string;
  /** Which document `claim` quotes. */
  about: "resume" | "job";
  claim: string;
  concern: string | null;
  verify: string[];
  strong_answer: string[];
};

/** The resume questions planned for an interview, in the order they were planned. Empty for any other round. */
export async function getResumeQuestions(sessionId: string): Promise<ResumeQuestionContext[]> {
  const db = getDb();
  const session = await db.interviewSession.findUnique({
    where: { id: sessionId },
    select: { resumeId: true, questionIds: true },
  });
  if (!session?.resumeId || !session.questionIds.length) return [];
  const rows = await db.resumeQuestion.findMany({
    where: { resumeId: session.resumeId, bankId: { in: session.questionIds } },
  });
  return rows
    .sort((a, b) => session.questionIds.indexOf(a.bankId) - session.questionIds.indexOf(b.bankId))
    .map((q) => ({
      id: q.bankId,
      prompt: q.prompt,
      topic: q.topic,
      about: q.kind === "job" ? "job" : "resume",
      claim: q.claim,
      concern: q.concern,
      verify: q.verify,
      strong_answer: q.strongAnswer,
    }));
}
