import { getDb } from "@/lib/db";
import { parseTurns } from "@/lib/interview/persistence";
import { MAX_TURNS_BYTES, readJson } from "@/lib/read-json";
import { checkWriteAccess } from "../auth";

/** Appends transcript turns. Re-sending a turn with the same seq is ignored, so retries are safe. */
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/turns">) {
  const { id } = await ctx.params;
  const denied = checkWriteAccess(id, request);
  if (denied) return denied;
  const turns = parseTurns(await readJson(request, MAX_TURNS_BYTES));
  if (!turns) return Response.json({ error: "invalid turns" }, { status: 400 });

  const db = getDb();
  const session = await db.interviewSession.findUnique({ where: { id }, select: { status: true, resumeId: true } });
  if (!session) return Response.json({ error: "not found" }, { status: 404 });
  if (session.status !== "live") return Response.json({ error: "interview already ended" }, { status: 409 });

  // Link each turn to its bank question (turns.question_id), so reports can group answers by topic.
  // Questions written from a resume have their own table and only count if they come from this interview's resume.
  const bankIds = [...new Set(turns.flatMap((t) => (t.questionBankId ? [t.questionBankId] : [])))];
  const questions = bankIds.length
    ? await db.question.findMany({ where: { bankId: { in: bankIds } }, select: { id: true, bankId: true } })
    : [];
  const resumeQuestions =
    bankIds.length && session.resumeId
      ? await db.resumeQuestion.findMany({
          where: { bankId: { in: bankIds }, resumeId: session.resumeId },
          select: { id: true, bankId: true },
        })
      : [];
  const byResumeId = new Map(resumeQuestions.map((q) => [q.bankId, q.id]));
  const byBankId = new Map(questions.map((q) => [q.bankId, q.id]));
  const { count } = await db.turn.createMany({
    data: turns.map(({ questionBankId, code, board, ...t }) => ({
      sessionId: id,
      ...t,
      ...(code ? { codeSnapshot: code } : {}),
      ...(board ? { boardSnapshot: board as object } : {}),
      questionId: questionBankId ? (byBankId.get(questionBankId) ?? null) : null,
      resumeQuestionId: questionBankId ? (byResumeId.get(questionBankId) ?? null) : null,
    })),
    skipDuplicates: true,
  });
  return Response.json({ saved: count });
}
