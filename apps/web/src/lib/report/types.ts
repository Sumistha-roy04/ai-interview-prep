/** The seven things every answer is scored on. The keys are stored in turn_scores.rubric_scores. */
export const CRITERIA = [
  { key: "technical_correctness", label: "Technical correctness" },
  { key: "conceptual_understanding", label: "Conceptual understanding" },
  { key: "relevance", label: "Relevance" },
  { key: "clarity", label: "Clarity" },
  { key: "communication", label: "Communication" },
  { key: "completeness", label: "Completeness" },
  { key: "practical_examples", label: "Practical examples" },
] as const;

export type CriterionKey = (typeof CRITERIA)[number]["key"];
/** Scores are 0 to 100; null means the criterion didn't apply to the question. */
export type CriterionScores = Record<CriterionKey, number | null>;

export type AnswerEvaluation = {
  /** The transcript turns this answer covers; the first one keys its turn_scores row. */
  seqs: number[];
  question: string;
  answer: string;
  topic: string;
  overall: number;
  isWeak: boolean;
  scores: CriterionScores;
  verdict: string;
  good: string[];
  missing: string[];
  mistakes: string[];
  betterAnswer: string;
  followUps: string[];
  suggestions: string[];
};

export type Delivery = {
  words: number | null;
  wpm: number | null;
  fillerCount: number;
  fillerWords: Record<string, number>;
};

export type InterviewReport = {
  scored: true;
  overall: number;
  accuracy: number | null;
  confidence: number | null;
  communication: number | null;
  relevance: number | null;
  summary: string;
  strengths: string[];
  improvements: string[];
  answers: AnswerEvaluation[];
  /** Answers that couldn't be scored because the model's allowance ran out part-way. */
  unscoredAnswers: number;
  delivery: Delivery;
};

export type Evaluation = InterviewReport | { scored: false; reason: "too_short" | "no_answers" };

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
export const score = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : null;
export const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && s.trim() !== "") : [];

export function criterionScores(v: unknown): CriterionScores {
  const raw = isObject(v) ? v : {};
  return Object.fromEntries(CRITERIA.map(({ key }) => [key, score(raw[key])])) as CriterionScores;
}

export function fillerWords(v: unknown): Record<string, number> {
  return isObject(v) ? Object.fromEntries(Object.entries(v).map(([word, n]) => [word, count(n)])) : {};
}

/** Accepts the voice service's snake_case reply or our own API's camelCase one. Null if it's neither. */
export function parseEvaluation(body: unknown): Evaluation | null {
  if (!isObject(body)) return null;
  if (body.scored === false) return { scored: false, reason: body.reason === "no_answers" ? "no_answers" : "too_short" };
  const overall = score(body.overall);
  if (body.scored !== true || overall === null || !Array.isArray(body.answers)) return null;
  const answers = body.answers.filter(isObject).flatMap((a): AnswerEvaluation[] => {
    const total = score(a.overall);
    const seqs = Array.isArray(a.seqs) ? a.seqs.filter((n): n is number => Number.isInteger(n)) : [];
    if (total === null || !seqs.length) return [];
    return [
      {
        seqs,
        question: text(a.question),
        answer: text(a.answer),
        topic: text(a.topic),
        overall: total,
        isWeak: (a.isWeak ?? a.is_weak) === true,
        scores: criterionScores(a.scores),
        verdict: text(a.verdict),
        good: strings(a.good),
        missing: strings(a.missing),
        mistakes: strings(a.mistakes),
        betterAnswer: text(a.betterAnswer ?? a.better_answer),
        followUps: strings(a.followUps ?? a.follow_ups),
        suggestions: strings(a.suggestions),
      },
    ];
  });
  if (!answers.length) return null;
  const d = isObject(body.delivery) ? body.delivery : {};
  const wpm = d.wpm;
  return {
    scored: true,
    overall,
    accuracy: score(body.accuracy),
    confidence: score(body.confidence),
    communication: score(body.communication),
    relevance: score(body.relevance),
    summary: text(body.summary),
    strengths: strings(body.strengths),
    improvements: strings(body.improvements),
    answers,
    unscoredAnswers: count(body.unscoredAnswers ?? body.unscored_answers),
    delivery: {
      words: typeof d.words === "number" ? count(d.words) : null,
      wpm: typeof wpm === "number" ? count(wpm) : null,
      fillerCount: count(d.fillerCount ?? d.filler_count),
      fillerWords: fillerWords(d.fillerWords ?? d.filler_words),
    },
  };
}

/** Bank topics are ids like "arrays_hashing" or "conflict_m" (a managerial variant); show them as words. */
export function topicLabel(topic: string): string {
  const words = topic.replace(/_m$/, "").replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Stored scores are 0 to 100; answers are shown out of 10, with a decimal only when there is one. */
export const outOfTen = (value: number): string => String(Math.round(value) / 10);
