import "server-only";
import { getDb } from "@/lib/db";
import { loadDashboard } from "@/lib/dashboard/load";
import type { PlanSettings } from "./input";
import { interviewTicks, studyKey, type StudyPlan } from "./progress";
import { buildPlan, type PlannedTask, type TaskKind } from "./schedule";

const asDate = (day: string) => new Date(`${day}T00:00:00Z`);
const asDay = (d: Date) => d.toISOString().slice(0, 10);
/** Prisma's codes for a table or column that isn't there: the latest migration hasn't been run. */
const NOT_MIGRATED = ["P2021", "P2022"];

/** The student's plan; null if they have none, "not_migrated" if the database is behind the code. */
export async function loadPlan(userId: string): Promise<StudyPlan | null | "not_migrated"> {
  try {
    const row = await getDb().studyPlan.findUnique({ where: { userId }, include: { tasks: true } });
    if (!row) return null;
    return {
      company: row.company,
      startDay: asDay(row.startDate),
      days: row.days,
      dailyMinutes: row.dailyMinutes,
      interviewDate: row.interviewDate ? asDay(row.interviewDate) : null,
      focus: row.weakTopics,
      builtAt: row.builtAt,
      tasks: row.tasks.map((t) => ({
        id: t.id, day: t.day, position: t.position, kind: t.kind as TaskKind, round: t.roundType,
        topic: t.topic, difficulty: t.difficulty, minutes: t.minutes, task: t.task,
      })),
    };
  } catch (e) {
    if (NOT_MIGRATED.includes(String((e as { code?: unknown }).code))) return "not_migrated";
    throw e;
  }
}

const taskRow = ({ round, ...t }: PlannedTask) => ({ ...t, roundType: round });

/** Makes a plan from the student's scores so far, in place of any earlier one. */
export async function createPlan(userId: string, s: PlanSettings, tz: string, today: string): Promise<void> {
  const { interviews, questions } = await loadDashboard(userId, tz);
  const { focus, tasks } = buildPlan({ interviews, questions, company: s.company, days: s.days, minutes: s.minutes });
  const db = getDb();
  await db.$transaction([
    db.studyPlan.deleteMany({ where: { userId } }),
    db.studyPlan.create({
      data: {
        userId,
        company: s.company,
        startDate: asDate(today),
        days: s.days,
        dailyMinutes: s.minutes,
        interviewDate: s.interviewDate ? asDate(s.interviewDate) : null,
        weakTopics: focus.map((f) => f.topic),
        tasks: { createMany: { data: tasks.map(taskRow) } },
      },
    }),
  ]);
}

/** Works out today and the days ahead again from the latest scores. Finished tasks stay; missed ones are planned afresh. */
export async function rebuildPlan(userId: string, tz: string, today: string): Promise<boolean> {
  const plan = await loadPlan(userId);
  if (!plan || plan === "not_migrated") return false;
  const from = Math.round((asDate(today).getTime() - asDate(plan.startDay).getTime()) / 86_400_000);
  if (from < 0 || from >= plan.days) return false;
  const { interviews, questions, completions } = await loadDashboard(userId, tz);
  const auto = interviewTicks(plan, interviews);
  const ticked = new Set(completions.map((c) => c.taskKey));
  const kept = plan.tasks.filter((t) => auto.has(t.id) || ticked.has(studyKey(t.id)));
  const usedToday = kept.filter((t) => t.day === from);
  const { focus, tasks } = buildPlan({
    interviews, questions, company: plan.company, days: plan.days, minutes: plan.dailyMinutes, from,
    learned: new Set(kept.flatMap((t) => (t.kind === "drill" && t.topic ? [t.topic] : []))),
    used: usedToday.reduce((n, t) => n + t.minutes, 0),
  });
  const firstFree = Math.max(-1, ...usedToday.map((t) => t.position)) + 1;
  const db = getDb();
  const { id } = await db.studyPlan.findUniqueOrThrow({ where: { userId }, select: { id: true } });
  await db.$transaction([
    db.studyTask.deleteMany({ where: { planId: id, id: { notIn: kept.map((t) => t.id) } } }),
    // Tasks ticked ahead of time keep their place on a later day, so new ones go after them.
    db.studyTask.createMany({
      data: tasks.map((t) => {
        const ahead = kept.filter((k) => k.day === t.day && t.day !== from);
        const offset = t.day === from ? firstFree : Math.max(-1, ...ahead.map((k) => k.position)) + 1;
        return { ...taskRow(t), position: t.position + offset, planId: id };
      }),
    }),
    db.studyPlan.update({ where: { id }, data: { builtAt: new Date(), weakTopics: focus.map((f) => f.topic) } }),
  ]);
  return true;
}
