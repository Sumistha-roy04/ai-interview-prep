/** What the dashboard knows about a student, read from saved activity. All scores are 0-100; null means not scored. */
export type Rubric = Partial<Record<RubricKey, number>>;
export type RubricKey =
  | "correctness"
  | "understanding"
  | "relevance"
  | "clarity"
  | "communication"
  | "completeness"
  | "examples";

export type AnswerRecord = { topic: string | null; score: number; rubric: Rubric };

export type ReportRecord = {
  overall: number;
  accuracy: number | null;
  confidence: number | null;
  communication: number | null;
  relevance: number | null;
  strengths: string[];
  improvements: string[];
};

export type InterviewRecord = {
  id: string;
  company: string;
  round: string;
  difficulty: number;
  /** When it started, and the same moment as a calendar day in the student's time zone. */
  at: Date;
  day: string;
  minutes: number | null;
  /** Finished but not scored yet: opening its report scores it. */
  awaitingScore: boolean;
  /** How many times the student actually spoke or typed. An interview opened and left counts for nothing. */
  answersGiven: number;
  /** Measured from the transcript's timing, not judged. */
  speech: { wordsPerMinute: number | null; fillerWords: number | null };
  report: ReportRecord | null;
  answers: AnswerRecord[];
};

export type DriveStatus = "interested" | "applied" | "shortlisted" | "closed";
export type Drive = {
  id: string;
  company: string;
  role: string;
  /** The date that matters next: the deadline, test or interview. */
  date: string | null;
  url: string | null;
  status: DriveStatus;
};
