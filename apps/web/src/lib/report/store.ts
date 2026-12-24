import "server-only";
import { parseBoard } from "@/lib/board/types";
import { parseBody } from "@/lib/body/types";
import { parseSnapshot } from "@/lib/coding/types";
import { getDb } from "@/lib/db";
import { getResumeQuestions } from "@/lib/resume/questions";
import { isSpoken } from "@/lib/replay/types";
import { parseVoice } from "@/lib/voice/delivery";
import { evaluateInterview, type EvaluationResult } from "./evaluate";
import { boardReport, codeReport, criterionScores, fillerWords, strings, type InterviewReport } from "./types";

export async function loadReport(sessionId: string): Promise<InterviewReport | null> {
  const session = await getDb().interviewSession.findUnique({
    where: { id: sessionId },
    select: {
      report: true,
      analytics: true,
      turns: { orderBy: { seq: "asc" }, select: { seq: true, speaker: true, text: true, score: true, codeSnapshot: true, boardSnapshot: true } },
    },
  });
  if (!session?.report) return null;
  const { report, analytics, turns } = session;
  return {
    scored: true,
    overall: report.overallScore,
    accuracy: report.accuracy,
    confidence: report.confidence,
    communication: report.communication,
    relevance: report.relevance,
    summary: report.summary,
    strengths: report.strengths,
    improvements: report.improvements,
    unscoredAnswers: report.unscoredAnswers,
    code: codeReport(report.coding),
    board: boardReport(report.board),
    answers: turns.flatMap((t) => {
      if (!t.score) return [];
      const d = (t.score.details ?? {}) as Record<string, unknown>;
      return [
        {
          seqs: [t.seq],
          question: t.score.question ?? "",
          answer: typeof d.answer === "string" ? d.answer : t.text,
          topic: t.score.topic ?? "",
          overall: t.score.overall,
          isWeak: t.score.isWeak,
          scores: criterionScores(t.score.rubricScores),
          verdict: t.score.feedback,
          good: strings(d.good),
          missing: strings(d.missing),
          mistakes: strings(d.mistakes),
          betterAnswer: t.score.modelAnswer ?? "",
          followUps: strings(d.follow_ups),
          suggestions: strings(d.suggestions),
        },
      ];
    }),
    delivery: {
      words: turns.reduce((n, t) => n + (t.speaker === "user" && isSpoken(t) ? t.text.split(/\s+/).filter(Boolean).length : 0), 0),
      wpm: analytics?.wpm ? Math.round(analytics.wpm) : null,
      fillerCount: analytics?.fillerCount ?? 0,
      fillerWords: fillerWords(analytics?.fillerWords),
    },
    body: parseBody(analytics?.bodyLanguage),
    voice: parseVoice(analytics?.voice),
  };
}

async function saveReport(sessionId: string, r: InterviewReport): Promise<void> {
  const db = getDb();
  const turns = await db.turn.findMany({ where: { sessionId }, select: { id: true, seq: true } });
  const idBySeq = new Map(turns.map((t) => [t.seq, t.id]));
  const report = {
    overallScore: r.overall,
    accuracy: r.accuracy,
    confidence: r.confidence,
    communication: r.communication,
    relevance: r.relevance,
    summary: r.summary,
    strengths: r.strengths,
    improvements: r.improvements,
    unscoredAnswers: r.unscoredAnswers,
    ...(r.code ? { coding: r.code } : {}),
    ...(r.board ? { board: r.board as object } : {}),
  };
  const analytics = {
    wpm: r.delivery.wpm,
    fillerCount: r.delivery.fillerCount,
    fillerWords: r.delivery.fillerWords,
  };
  await db.$transaction([
    db.report.upsert({ where: { sessionId }, create: { sessionId, ...report }, update: report }),
    db.sessionAnalytics.upsert({ where: { sessionId }, create: { sessionId, ...analytics }, update: analytics }),
    db.turnScore.deleteMany({ where: { turn: { sessionId } } }),
    db.turnScore.createMany({
      data: r.answers.flatMap((a) => {
        const turnId = idBySeq.get(a.seqs[0]);
        if (!turnId) return [];
        return {
          turnId,
          rubricScores: a.scores,
          overall: a.overall,
          feedback: a.verdict,
          modelAnswer: a.betterAnswer || null,
          isWeak: a.isWeak,
          question: a.question,
          topic: a.topic || null,
          details: {
            good: a.good,
            missing: a.missing,
            mistakes: a.mistakes,
            follow_ups: a.followUps,
            suggestions: a.suggestions,
            answer: a.answer,
          },
        };
      }),
    }),
    db.interviewSession.update({ where: { id: sessionId }, data: { status: "scored" } }),
  ]);
}

// Two tabs or a double click must not pay for the same analysis twice.
const running = new Map<string, Promise<EvaluationResult | null>>();

/** The saved report, or a new one made from the saved transcript. Null if the interview isn't over (or isn't there). */
export function getOrCreateReport(sessionId: string): Promise<EvaluationResult | null> {
  const current = running.get(sessionId);
  if (current) return current;
  const task = createReport(sessionId).finally(() => running.delete(sessionId));
  running.set(sessionId, task);
  return task;
}

async function createReport(sessionId: string): Promise<EvaluationResult | null> {
  const existing = await loadReport(sessionId);
  if (existing) return { ok: true, evaluation: existing };

  const session = await getDb().interviewSession.findUnique({
    where: { id: sessionId },
    select: {
      status: true,
      companyMode: true,
      roundType: true,
      difficulty: true,
      persona: true,
      language: true,
      questionIds: true,
      analytics: { select: { bodyLanguage: true } },
      turns: { orderBy: { seq: "asc" }, include: { question: { select: { bankId: true } }, resumeQuestion: { select: { bankId: true } } } },
    },
  });
  if (!session || session.status !== "ended") return null;

  const result = await evaluateInterview({
    company: session.companyMode,
    round: session.roundType,
    difficulty: session.difficulty,
    persona: session.persona,
    language: session.language,
    questionIds: session.questionIds,
    questionContext: session.roundType === "resume" ? await getResumeQuestions(sessionId) : [],
    turns: session.turns.map((t) => ({
      seq: t.seq,
      speaker: t.speaker,
      text: t.text,
      startMs: t.startMs,
      endMs: t.endMs,
      questionBankId: t.resumeQuestion?.bankId ?? t.question?.bankId,
      code: parseSnapshot(t.codeSnapshot) ?? undefined,
      board: parseBoard(t.boardSnapshot) ?? undefined,
    })),
  });
  if (result.ok && result.evaluation.scored) {
    result.evaluation.body = parseBody(session.analytics?.bodyLanguage); // measured in the browser, saved at the end
    try {
      await saveReport(sessionId, result.evaluation);
    } catch (e) {
      // The candidate still gets to read it now, even if it couldn't be stored.
      console.error("saving the report failed:", e);
    }
  }
  return result;
}
