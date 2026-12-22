/** The profile and questions the voice service returns (services/voice/app/resume.py). Safe to import in the browser. */
export type Education = { institution: string; degree: string; dates: string; details: string };
export type SkillGroup = { category: string; items: string[] };
export type Project = { name: string; dates: string; tech: string[]; points: string[] };
export type Experience = {
  organisation: string;
  role: string;
  kind: "internship" | "job" | "other";
  dates: string;
  points: string[];
};
export type Claim = {
  quote: string;
  about: string;
  kind: "unclear" | "possibly_exaggerated" | "no_evidence";
  reason: string;
  fix: string;
};
export type ResumeProfile = {
  is_resume: boolean;
  headline: string;
  education: Education[];
  skills: SkillGroup[];
  projects: Project[];
  experience: Experience[];
  achievements: string[];
  claims: Claim[];
};

export const FOCUSES = [
  { value: "mixed", label: "Mixed" },
  { value: "projects", label: "Projects" },
  { value: "skills", label: "Skills" },
  { value: "experience", label: "Experience" },
  { value: "claims", label: "Weak lines" },
] as const;
export type Focus = (typeof FOCUSES)[number]["value"];
export const isFocus = (v: unknown): v is Focus => FOCUSES.some((f) => f.value === v);

export const MAX_FILE_BYTES = 4 * 1024 * 1024; // Vercel refuses request bodies over 4.5 MB
export const MAX_INTERVIEW_QUESTIONS = 5;
export const DEFAULT_INTERVIEW_QUESTIONS = 3;

/** What the page shows for one question. The points a strong answer covers stay on the server until it's been answered. */
export type QuestionView = {
  id: string;
  kind: string;
  topic: string;
  difficulty: number;
  prompt: string;
  claim: string;
  concern: string | null;
  /** How it went in the latest scored interview that asked it: the average (0-100) over the answer and its follow-ups. */
  result: { sessionId: string; score: number; suggestions: string[]; strongAnswer: string[] } | null;
};
