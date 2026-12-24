/** Today's tasks and the recommendations, both derived from what the student has done so far. */
import { daysBetween, formatDay, relativeDay } from "./dates";
import { aRound, companyLabel, interviewHref, isTechnical, roundLabel } from "./labels";
import { scored, weaknesses, type Weakness } from "./metrics";
import type { Drive, InterviewRecord } from "./types";

export type BankQuestion = { id: string; topic: string; round: string; difficulty: number; companies: string[]; prompt: string };

export type Task = {
  key: string;
  title: string;
  detail: string;
  href: string | null;
  done: boolean;
  /** "auto" ticks itself from saved activity; "manual" is ticked by the student. */
  completion: "auto" | "manual";
};

const COMPANY_MODES = ["google", "microsoft", "amazon", "startup"];
export const modeFor = (company: string) => COMPANY_MODES.find((m) => company.toLowerCase().includes(m)) ?? "general";

/** Stable pick: the same day and list always give the same item. */
function pick<T>(items: T[], seed: string): T | undefined {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return items.length ? items[h % items.length] : undefined;
}

/** The next round worth practising: the weakest topic's round, then one never tried, then the lowest scoring. */
export function nextRound(interviews: InterviewRecord[], weak: Weakness[]): { round: string; topic?: string; why: string } {
  const topic = weak.find((w) => w.kind === "topic" && w.round);
  if (topic) return { round: topic.round!, topic: topic.id, why: `${topic.label} is your lowest topic at ${topic.score}` };
  const tried = new Set(interviews.filter((i) => i.answersGiven > 0).map((i) => i.round));
  const untried = ["behavioral", "technical", "coding", "hr", "system_design", "managerial"].find((r) => !tried.has(r));
  if (untried) return { round: untried, why: tried.size ? `You haven't tried ${aRound(untried)} round yet` : "A good first round" };
  const lowest = [...scored(interviews)].sort((a, b) => a.report.overall - b.report.overall)[0];
  return lowest
    ? { round: lowest.round, why: `Your lowest round so far, at ${lowest.report.overall}` }
    : { round: "behavioral", why: "Keep your practice going" };
}

/** One step up after a strong score in that round, one down after a weak one. */
export const nextDifficulty = (interviews: InterviewRecord[], round: string) => {
  const last = scored(interviews).find((i) => i.round === round);
  if (!last) return 2;
  const step = last.report.overall >= 80 ? 1 : last.report.overall < 50 ? -1 : 0;
  return Math.min(5, Math.max(1, last.difficulty + step));
};

/** The nearest open drive in the next two weeks, as something to practise for. `alreadyDoing` is today's other round. */
export function driveTask(drives: Drive[], doneToday: InterviewRecord[], today: string, alreadyDoing: string | null): Task | null {
  const drive = nearestDrive(drives, today);
  if (!drive || daysBetween(today, drive.date) > 14) return null;
  const mode = modeFor(drive.company);
  const round = alreadyDoing === "hr" ? "technical" : "hr";
  return {
    key: `drive:${drive.id}`,
    title: `Practise for ${drive.company}`,
    detail: `${drive.role}, ${relativeDay(drive.date, today)} (${formatDay(drive.date)})`,
    href: interviewHref({ round, company: mode }),
    done: doneToday.some((i) => i.round === round && i.company === mode),
    completion: "auto",
  };
}

export function nearestDrive(drives: Drive[], today: string): (Drive & { date: string }) | null {
  const open = drives.filter((d): d is Drive & { date: string } => d.status !== "closed" && d.date !== null && daysBetween(today, d.date) >= 0);
  return open.sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
}

/**
 * The list is worked out from activity before today, so it stays the same all day while the ticks change.
 * `completed` holds the keys the student ticked today.
 */
export function todaysTasks(o: {
  interviews: InterviewRecord[];
  drives: Drive[];
  questions: BankQuestion[];
  completed: Set<string>;
  today: string;
}): Task[] {
  const before = o.interviews.filter((i) => i.day < o.today);
  const doneToday = o.interviews.filter((i) => i.day === o.today && i.answersGiven > 0);
  const weak = weaknesses(before, 20);
  const tasks: Task[] = [];

  const next = nextRound(before, weak);
  tasks.push({
    key: `interview:${next.round}`,
    title: before.some((i) => i.answersGiven > 0) ? `Do ${aRound(next.round)} interview` : "Do your first mock interview",
    detail: next.why,
    href: interviewHref({ round: next.round, topic: next.topic, difficulty: nextDifficulty(before, next.round) }),
    done: doneToday.some((i) => i.round === next.round),
    completion: "auto",
  });

  const drive = driveTask(o.drives, doneToday, o.today, next.round);
  if (drive) tasks.push(drive);

  const last = scored(before)[0];
  if (last && daysBetween(last.day, o.today) <= 7) {
    tasks.push({
      key: `review:${last.id}`,
      title: "Review your last feedback",
      detail: `${roundLabel(last.round)} at ${companyLabel(last.company)}, scored ${last.report.overall}`,
      href: reportHref(last.id),
      done: o.completed.has(`review:${last.id}`),
      completion: "manual",
    });
  }

  const weakTopics = new Set(weak.filter((w) => w.kind === "topic").map((w) => w.id));
  const wanted = o.questions.filter((q) => (weakTopics.size ? weakTopics.has(q.topic) : q.round === next.round));
  const pool = wanted.length ? wanted : o.questions;
  const question = pick([...pool].sort((a, b) => a.id.localeCompare(b.id)), o.today);
  if (question) {
    tasks.push({
      key: `question:${question.id}`,
      title: "Answer one question out loud",
      detail: question.prompt,
      href: null,
      done: o.completed.has(`question:${question.id}`),
      completion: "manual",
    });
  }
  return tasks;
}

/** Keys the student may tick by hand; anything else is refused by the server. */
export const isManualTaskKey = (key: unknown): key is string =>
  typeof key === "string" && /^(review|question|study):[a-zA-Z0-9-]{1,80}$/.test(key);

export const reportHref = (id: string) => `/interview/report/${id}`;

export type Recommendation = { id: string; text: string; source: string; href: string; action: string };

/**
 * Advice written by the evaluator about this student's own answers, newest interview first and without
 * repeats, followed by one practice step aimed at the weakest topic. Empty until something is scored.
 */
export function recommendations(interviews: InterviewRecord[], today: string, limit = 4): Recommendation[] {
  const all = scored(interviews);
  if (!all.length) return [];
  const out: Recommendation[] = [];
  const seen = new Set<string>();
  const weak = weaknesses(interviews, 20).find((w) => w.kind === "topic" && w.round);
  if (weak) {
    out.push({
      id: `topic:${weak.id}`,
      text: `Practise ${/^[A-Z]{2}/.test(weak.label) ? weak.label : weak.label.charAt(0).toLowerCase() + weak.label.slice(1)} next. It is your lowest topic, averaging ${weak.score} over ${weak.samples} ${weak.samples === 1 ? "answer" : "answers"}.`,
      source: isTechnical(weak.round!) ? "From your technical answers" : "From your interview answers",
      href: interviewHref({ round: weak.round!, topic: weak.id, difficulty: nextDifficulty(interviews, weak.round!) }),
      action: "Start practice",
    });
  }
  // One suggestion from each recent interview before a second from any of them.
  const recent = all.slice(0, 5);
  for (let n = 0; n < 3; n++) {
    for (const i of recent) {
      const text = i.report.improvements[n]?.trim();
      if (!text || seen.has(text.toLowerCase()) || out.length >= limit) continue;
      seen.add(text.toLowerCase());
      out.push({
        id: `${i.id}:${n}`,
        text,
        source: `From ${aRound(i.round)} interview, ${relativeDay(i.day, today)}`,
        href: reportHref(i.id),
        action: "See the feedback",
      });
    }
  }
  return out;
}
