import { TECHNICAL_ROUNDS } from "@/lib/interview/modes";
import type { RubricKey } from "./types";

/** Shorter than the setup screen's names, which explain the round to someone choosing it. */
const ROUND_LABELS: Record<string, string> = {
  behavioral: "Behavioral",
  coding: "Coding",
  system_design: "System design",
  technical: "Technical",
  hr: "HR",
  managerial: "Managerial",
  resume: "Resume",
};
const TOPIC_LABELS: Record<string, string> = {
  arrays_hashing: "Arrays and hashing",
  oop: "OOP",
  dbms: "DBMS",
  os: "Operating systems",
  cloud_devops: "Cloud and DevOps",
  dsa_concepts: "Data structures and algorithms",
  url_shortener: "URL shortener",
  api_gateway: "API gateway",
  are_right_a_lot: "Being right, a lot",
};

const humanize = (id: string) => {
  const words = id.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const isTechnical = (round: string) => (TECHNICAL_ROUNDS as readonly string[]).includes(round);
export const roundLabel = (round: string) => ROUND_LABELS[round] ?? humanize(round);
/** For the middle of a sentence: "a coding round", "an HR round". */
export function aRound(round: string): string {
  const name = round === "hr" ? "HR" : roundLabel(round).toLowerCase();
  return `${/^([aeiou]|HR)/.test(name) ? "an" : "a"} ${name}`;
}
export const topicLabel = (topic: string) => TOPIC_LABELS[topic] ?? humanize(topic.replace(/_(m|hr)$/, "")) /* "conflict_m" is the managerial variant */;
export const companyLabel = (company: string) => humanize(company);

export const RUBRIC_LABELS: Record<RubricKey, string> = {
  correctness: "Technical correctness",
  understanding: "Conceptual understanding",
  relevance: "Relevance",
  clarity: "Clarity",
  communication: "Communication",
  completeness: "Completeness",
  examples: "Practical examples",
};

/** `topic`: a bank topic the interview should include a question on. */
export function interviewHref(o: { round: string; topic?: string | null; company?: string; difficulty?: number }): string {
  if (o.round === "resume") return "/resume"; // these start from an uploaded resume, not the room's setup screen
  const q = new URLSearchParams({ round: o.round });
  if (o.topic) q.set("topic", o.topic);
  if (o.company) q.set("company", o.company);
  if (o.difficulty) q.set("difficulty", String(o.difficulty));
  return `/interview/room?${q}`;
}
