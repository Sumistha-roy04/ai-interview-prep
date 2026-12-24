import type { ResumeProfile } from "@/lib/resume/types";

/** A resume being written in the builder. Stored as JSON in resume_drafts.content; safe to import in the browser. */
export type DraftEducation = { institution: string; degree: string; dates: string; details: string };
export type DraftJob = { role: string; organisation: string; dates: string; points: string[] };
export type DraftProject = { name: string; tech: string; link: string; dates: string; points: string[] };
export type DraftSkills = { category: string; items: string };

export const SECTIONS = [
  { key: "summary", label: "Summary" },
  { key: "education", label: "Education" },
  { key: "experience", label: "Experience" },
  { key: "projects", label: "Projects" },
  { key: "skills", label: "Skills" },
  { key: "achievements", label: "Achievements" },
] as const;
export type SectionKey = (typeof SECTIONS)[number]["key"];

export type Draft = {
  name: string;
  email: string;
  phone: string;
  location: string;
  links: string[];
  summary: string;
  education: DraftEducation[];
  experience: DraftJob[];
  projects: DraftProject[];
  skills: DraftSkills[];
  achievements: string[];
  /** Every section, top to bottom. Empty ones are left out of the PDF. */
  order: SectionKey[];
  /** Smaller type and spacing, to fit one page. */
  compact: boolean;
};

export const MAX_DRAFTS = 10;
export const MAX_DRAFT_BYTES = 100_000;
const DEFAULT_ORDER = SECTIONS.map((s) => s.key);

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
/** Kept as typed, spaces included, or the cursor would jump while someone is typing. Control characters go. */
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").slice(0, max).toWellFormed() : "");
const list = <T>(v: unknown, max: number, read: (x: unknown) => T | null): T[] =>
  Array.isArray(v) ? v.slice(0, max).flatMap((x) => read(x) ?? []) : [];
const texts = (v: unknown, count: number, max: number) =>
  Array.isArray(v) ? v.slice(0, count).filter((x) => typeof x === "string").map((x) => text(x, max)) : [];

const LINE = 400;
const SHORT = 120;

/** Any JSON in, a well-formed draft out. Unknown fields are dropped and everything has a size limit. */
export function parseDraft(v: unknown): Draft {
  const o = isObject(v) ? v : {};
  const object = <T>(read: (x: Raw) => T) => (x: unknown) => (isObject(x) ? read(x) : null);
  const order = [...new Set(Array.isArray(o.order) ? o.order : [])].filter((k): k is SectionKey => DEFAULT_ORDER.includes(k as SectionKey));
  return {
    name: text(o.name, SHORT),
    email: text(o.email, SHORT),
    phone: text(o.phone, 40),
    location: text(o.location, SHORT),
    links: texts(o.links, 5, 200),
    summary: text(o.summary, 800),
    education: list(o.education, 6, object((e) => ({ institution: text(e.institution, SHORT), degree: text(e.degree, SHORT), dates: text(e.dates, 40), details: text(e.details, 200) }))),
    experience: list(o.experience, 10, object((e) => ({ role: text(e.role, SHORT), organisation: text(e.organisation, SHORT), dates: text(e.dates, 40), points: texts(e.points, 10, LINE) }))),
    projects: list(o.projects, 10, object((e) => ({ name: text(e.name, SHORT), tech: text(e.tech, 200), link: text(e.link, 200), dates: text(e.dates, 40), points: texts(e.points, 10, LINE) }))),
    skills: list(o.skills, 10, object((e) => ({ category: text(e.category, 60), items: text(e.items, 500) }))),
    achievements: texts(o.achievements, 12, LINE),
    order: [...order, ...DEFAULT_ORDER.filter((k) => !order.includes(k))],
    compact: o.compact === true,
  };
}

/** Experience goes above projects only for someone who has some. */
export const emptyDraft = (): Draft => ({
  ...parseDraft({}),
  education: [{ institution: "", degree: "", dates: "", details: "" }],
  projects: [{ name: "", tech: "", link: "", dates: "", points: [""] }],
  skills: [{ category: "", items: "" }],
});

/** Starts a draft from a resume that was read earlier. Contact details come from the file: the model never saw them. */
export function draftFromResume(
  p: ResumeProfile,
  contact: { name: string; email: string; phone: string; links: string[] } | null,
): Draft {
  return parseDraft({
    ...contact,
    education: p.education,
    experience: p.experience.map((e) => ({ ...e, points: [...e.points] })),
    projects: p.projects.map((x) => ({ ...x, tech: x.tech.join(", "), link: "" })),
    skills: p.skills.map((s) => ({ category: s.category, items: s.items.join(", ") })),
    achievements: p.achievements,
  });
}

/** What the PDF prints: blank lines and entries dropped, sections in order, empty ones left out. */
export function printable(d: Draft): Draft & { order: SectionKey[] } {
  const t = (s: string) => s.replace(/\s+/g, " ").trim();
  const trimmed = <T extends object>(x: T): T =>
    Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === "string" ? t(v) : Array.isArray(v) ? v.map(t).filter(Boolean) : v])) as T;
  const filled = (x: object) => Object.values(x).some((v) => (Array.isArray(v) ? v.length : v));
  const out: Draft = {
    ...d,
    name: t(d.name), email: t(d.email), phone: t(d.phone), location: t(d.location), summary: t(d.summary),
    links: d.links.map(t).filter(Boolean),
    education: d.education.map(trimmed).filter(filled),
    experience: d.experience.map(trimmed).filter(filled),
    projects: d.projects.map(trimmed).filter(filled),
    skills: d.skills.map(trimmed).filter((s) => s.items),
    achievements: d.achievements.map(t).filter(Boolean),
  };
  return { ...out, order: d.order.filter((k) => out[k].length > 0) };
}

/** Only web links become clickable, whatever someone types. */
export function linkTarget(link: string): string | null {
  const url = /^https?:\/\//i.test(link) ? link : `https://${link}`;
  try {
    const { protocol, hostname, href } = new URL(url);
    return /^https?:$/.test(protocol) && hostname.includes(".") ? href : null;
  } catch {
    return null;
  }
}

// The PDF's font has Latin, Greek and Cyrillic letters, but no Indian or East Asian scripts, and no emoji.
const UNPRINTABLE = /[^\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Common}\p{Script=Inherited}]|\p{Extended_Pictographic}/gu;

/** Characters that would print as empty boxes. © ® ™ count as pictographs in Unicode but are in the font. */
export const unprintable = (s: string): string[] => [...new Set((s.match(UNPRINTABLE) ?? []).filter((c) => !/[©®™↔]/.test(c)))];

/** Things to sort out before sending the resume to anyone. */
export function draftProblems(d: Draft): string[] {
  const p = printable(d);
  const all = JSON.stringify([p.name, p.email, p.phone, p.location, p.links, p.summary, p.education, p.experience, p.projects, p.skills, p.achievements]);
  const lines = [...p.experience, ...p.projects].flatMap((x) => x.points).concat(p.achievements, p.summary);
  const blanks = lines.filter((l) => /\[[^\[\]]{1,80}\]/.test(l)).length;
  const problems = [];
  if (!p.name) problems.push("Add your name.");
  if (!p.email) problems.push("Add your email address.");
  if (!p.phone) problems.push("Add your phone number.");
  if (!p.education.length) problems.push("Add your education.");
  if (!p.experience.length && !p.projects.length) problems.push("Add at least one project or job.");
  if (!p.skills.length) problems.push("Add your skills.");
  if (blanks) problems.push(`Fill in the [square brackets] in ${blanks === 1 ? "1 line" : `${blanks} lines`}.`);
  const odd = unprintable(all);
  if (odd.length) problems.push(`These characters can't be printed: ${odd.slice(0, 6).join(" ")}`);
  return problems;
}
