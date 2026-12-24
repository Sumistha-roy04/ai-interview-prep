import "server-only";
import { getDb } from "@/lib/db";
import { dayOf } from "./dates";
import { toAnswer, toReport } from "./evaluation";
import type { BankQuestion } from "./plan";
import type { Drive, InterviewRecord } from "./types";

export type DashboardData = {
  name: string | null;
  targetCompanies: string[];
  interviews: InterviewRecord[];
  questions: BankQuestion[];
  /** Null when the placement tables haven't been created yet, so the rest of the dashboard still works. */
  drives: Drive[] | null;
  /** Every task ticked by hand, on any day. */
  completions: { day: string; taskKey: string }[];
};

const MAX_INTERVIEWS = 200;
const MAX_COMPLETIONS = 3000;
const TABLE_MISSING = "P2021";

async function ifTableExists<T>(query: Promise<T>): Promise<T | null> {
  try {
    return await query;
  } catch (e) {
    if ((e as { code?: unknown }).code === TABLE_MISSING) return null;
    throw e;
  }
}

/** Everything the dashboard shows about one student. Every query is limited to `userId`. */
export async function loadDashboard(userId: string, tz: string): Promise<DashboardData> {
  const db = getDb();
  const [user, sessions, questions, drives, completions] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { name: true, targetCompanies: true } }),
    db.interviewSession.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: MAX_INTERVIEWS,
      select: {
        id: true,
        companyMode: true,
        roundType: true,
        difficulty: true,
        startedAt: true,
        endedAt: true,
        createdAt: true,
        status: true,
        report: { omit: { summary: true, readinessByCompany: true } },
        analytics: { select: { wpm: true, fillerCount: true } },
        _count: { select: { turns: { where: { speaker: "user" } } } },
        turns: {
          where: { speaker: "user", score: { isNot: null } },
          select: {
            score: { select: { overall: true, rubricScores: true, topic: true } },
            question: { select: { topic: true } },
          },
        },
      },
    }),
    db.question.findMany({ select: { bankId: true, topic: true, roundType: true, difficulty: true, companies: true, prompt: true } }),
    ifTableExists(db.placementDrive.findMany({ where: { userId }, orderBy: [{ keyDate: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], take: 100 })),
    ifTableExists(db.taskCompletion.findMany({ where: { userId }, orderBy: { day: "desc" }, take: MAX_COMPLETIONS, select: { day: true, taskKey: true } })),
  ]);

  return {
    name: user?.name ?? null,
    targetCompanies: user?.targetCompanies ?? [],
    interviews: sessions.map((s) => {
      const at = s.startedAt ?? s.createdAt;
      return {
        id: s.id,
        company: s.companyMode,
        round: s.roundType,
        difficulty: s.difficulty,
        at,
        day: dayOf(at, tz),
        minutes: s.endedAt ? Math.max(1, Math.round((s.endedAt.getTime() - at.getTime()) / 60_000)) : null,
        awaitingScore: s.status === "ended" && !s.report,
        answersGiven: s._count.turns,
        speech: { wordsPerMinute: s.analytics?.wpm ?? null, fillerWords: s.analytics?.fillerCount ?? null },
        report: s.report ? toReport(s.report) : null,
        answers: s.turns.flatMap((t) => (t.score ? [toAnswer(t.score, t.score.topic ?? t.question?.topic ?? null)] : [])),
      };
    }),
    questions: questions.map((q) => ({ id: q.bankId, topic: q.topic, round: q.roundType, difficulty: q.difficulty, companies: q.companies, prompt: q.prompt })),
    drives:
      drives?.map((d) => ({
        id: d.id,
        company: d.company,
        role: d.role,
        date: d.keyDate ? d.keyDate.toISOString().slice(0, 10) : null,
        url: d.url,
        status: d.status,
      })) ?? null,
    completions: completions?.map((c) => ({ day: c.day.toISOString().slice(0, 10), taskKey: c.taskKey })) ?? [],
  };
}
