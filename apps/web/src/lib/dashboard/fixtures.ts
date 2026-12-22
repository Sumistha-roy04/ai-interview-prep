/** Builders for the dashboard tests. Not used by the app. */
import type { AnswerRecord, InterviewRecord } from "./types";

export const TODAY = "2026-12-22";
let n = 0;

export function interview(
  o: Partial<InterviewRecord> & { overall?: number; answers?: AnswerRecord[]; improvements?: string[] } = {},
): InterviewRecord {
  const { overall = 70, improvements = [], ...rest } = o;
  const day = o.day ?? TODAY;
  return {
    id: `i${++n}`,
    company: "google",
    round: "behavioral",
    difficulty: 3,
    at: new Date(`${day}T10:00:00Z`),
    day,
    minutes: 12,
    awaitingScore: false,
    answersGiven: 4,
    speech: { wordsPerMinute: null, fillerWords: null },
    report: { overall, accuracy: 70, confidence: 70, communication: 70, relevance: 70, strengths: [], improvements },
    answers: [],
    ...rest,
  };
}
