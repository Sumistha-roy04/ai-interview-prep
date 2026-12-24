/** What is done, what was missed and what is next, worked out from the saved plan and the student's activity. */
import { addDays, daysBetween } from "@/lib/dashboard/dates";
import { aRound, interviewHref, topicLabel } from "@/lib/dashboard/labels";
import { scored } from "@/lib/dashboard/metrics";
import { reportHref, type Task } from "@/lib/dashboard/plan";
import type { InterviewRecord } from "@/lib/dashboard/types";
import type { CompanyMode } from "@/lib/interview/modes";
import type { PlannedTask, TaskKind } from "./schedule";

export type StudyPlan = {
  company: CompanyMode;
  startDay: string;
  days: number;
  dailyMinutes: number;
  interviewDate: string | null;
  focus: string[];
  builtAt: Date;
  tasks: (PlannedTask & { id: string })[];
};

export type PlanTask = Task & { id: string; kind: TaskKind; minutes: number };
export type PlanDay = { index: number; day: string; minutes: number; tasks: PlanTask[] };
export type PlanProgress = {
  /** Today's place in the plan. Past the end once it's over. */
  index: number;
  over: boolean;
  days: PlanDay[];
  today: PlanTask[];
  /** Undone tasks from earlier days, oldest first. */
  missed: PlanTask[];
  done: number;
  total: number;
  minutesDone: number;
  /** Interviews scored since the days ahead were worked out. */
  newScores: number;
};

export const studyKey = (id: string) => `study:${id}`;

/** Each interview ticks off one planned interview: the earliest unticked one of the same round that was due by then. */
export function interviewTicks(plan: Pick<StudyPlan, "startDay" | "tasks">, interviews: InterviewRecord[]): Set<string> {
  const planned = plan.tasks.filter((t) => t.kind === "interview").sort((a, b) => a.day - b.day || a.position - b.position);
  const ticked = new Set<string>();
  const given = interviews.filter((i) => i.answersGiven > 0 && i.day >= plan.startDay).sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const i of given) {
    const day = daysBetween(plan.startDay, i.day);
    const match = planned.find((t) => !ticked.has(t.id) && t.round === i.round && t.day <= day);
    if (match) ticked.add(match.id);
  }
  return ticked;
}

function present(t: StudyPlan["tasks"][number], plan: StudyPlan, done: boolean, lastReport: string | null): PlanTask {
  const base = { key: studyKey(t.id), id: t.id, kind: t.kind, minutes: t.minutes, done };
  const topic = t.topic ? topicLabel(t.topic) : "";
  switch (t.kind) {
    case "interview":
      return {
        ...base,
        title: `Do ${aRound(t.round!)} interview`,
        detail: `${t.minutes} min${topic ? `, with a question on ${/^[A-Z]{2}/.test(topic) ? topic : topic.charAt(0).toLowerCase() + topic.slice(1)}` : ""}`,
        href: interviewHref({ round: t.round!, topic: t.topic, company: plan.company, difficulty: t.difficulty ?? undefined }),
        completion: "auto",
      };
    case "drill":
      return { ...base, title: `Learn: ${topic}`, detail: `${t.minutes} min. ${t.task}`, href: null, completion: "manual" };
    case "question":
      return { ...base, title: `${t.round === "coding" ? "Solve" : "Answer out loud"}: ${topic}`, detail: `${t.minutes} min. ${t.task}`, href: null, completion: "manual" };
    case "review":
      return { ...base, title: "Go over your feedback", detail: `${t.minutes} min. ${t.task}`, href: lastReport, completion: "manual" };
  }
}

export function planProgress(plan: StudyPlan, interviews: InterviewRecord[], ticked: Set<string>, today: string): PlanProgress {
  const auto = interviewTicks(plan, interviews);
  const last = scored(interviews)[0];
  const lastReport = last ? reportHref(last.id) : null;
  const index = daysBetween(plan.startDay, today);
  const days = Array.from({ length: plan.days }, (_, n): PlanDay => {
    const tasks = plan.tasks
      .filter((t) => t.day === n)
      .sort((a, b) => a.position - b.position)
      .map((t) => present(t, plan, t.kind === "interview" ? auto.has(t.id) : ticked.has(studyKey(t.id)), lastReport));
    return { index: n, day: addDays(plan.startDay, n), minutes: tasks.reduce((s, t) => s + t.minutes, 0), tasks };
  });
  const all = days.flatMap((d) => d.tasks);
  const done = all.filter((t) => t.done);
  return {
    index,
    over: index >= plan.days,
    days,
    today: days[index]?.tasks ?? [],
    missed: days.filter((d) => d.index < index).flatMap((d) => d.tasks.filter((t) => !t.done)),
    done: done.length,
    total: all.length,
    minutesDone: done.reduce((s, t) => s + t.minutes, 0),
    newScores: scored(interviews).filter((i) => i.at > plan.builtAt).length,
  };
}
