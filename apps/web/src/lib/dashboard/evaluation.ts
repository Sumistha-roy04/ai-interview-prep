/** The one place that knows how the answer evaluator stores its scores. */
import type { AnswerRecord, ReportRecord, Rubric, RubricKey } from "./types";

/** Our short names against the keys saved in turn_scores.rubric_scores. */
const KEYS: Record<RubricKey, string> = {
  correctness: "technical_correctness",
  understanding: "conceptual_understanding",
  relevance: "relevance",
  clarity: "clarity",
  communication: "communication",
  completeness: "completeness",
  examples: "practical_examples",
};

const score = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100 ? Math.round(v) : null;

export function toRubric(json: unknown): Rubric {
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const out: Rubric = {};
  for (const [key, saved] of Object.entries(KEYS) as [RubricKey, string][]) {
    const v = score(o[saved]);
    if (v !== null) out[key] = v;
  }
  return out;
}

export function toAnswer(row: { overall: number; rubricScores: unknown }, topic: string | null): AnswerRecord {
  return { topic, score: row.overall, rubric: toRubric(row.rubricScores) };
}

type ReportRow = {
  overallScore: number;
  accuracy: number | null;
  confidence: number | null;
  communication: number | null;
  relevance: number | null;
  strengths: string[];
  improvements: string[];
};

export function toReport(row: ReportRow): ReportRecord {
  return {
    overall: row.overallScore,
    accuracy: row.accuracy,
    confidence: row.confidence,
    communication: row.communication,
    relevance: row.relevance,
    strengths: row.strengths,
    improvements: row.improvements,
  };
}
