"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { getDb } from "@/lib/db";
import { dayOf, TIME_ZONE_COOKIE, validTimeZone } from "@/lib/dashboard/dates";
import { isDriveStatus, parseDrive } from "@/lib/dashboard/drive-input";
import { isManualTaskKey } from "@/lib/dashboard/plan";
import { isUuid } from "@/lib/interview/persistence";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { ok: boolean; error?: string };

const MAX_DRIVES = 100;

/** The signed-in student's id. Each action checks this itself, because actions can be called directly. */
async function requireUser(): Promise<{ id: string; email: string } | null> {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  return user?.email ? { id: user.id, email: user.email } : null;
}

const SIGNED_OUT: ActionResult = { ok: false, error: "Your session ended. Sign in again." };

async function ensureProfile(user: { id: string; email: string }) {
  await getDb().user.upsert({ where: { id: user.id }, create: user, update: {} });
}

export async function addDrive(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await requireUser();
  if (!user) return SIGNED_OUT;
  const parsed = parseDrive(Object.fromEntries(form));
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const { company, role, date, url } = parsed.drive;
  const db = getDb();
  await ensureProfile(user);
  if ((await db.placementDrive.count({ where: { userId: user.id } })) >= MAX_DRIVES) {
    return { ok: false, error: `You can track up to ${MAX_DRIVES} opportunities. Remove one first.` };
  }
  // Tracking the same live opening twice should change nothing.
  const exists = url ? await db.placementDrive.findFirst({ where: { userId: user.id, url, role }, select: { id: true } }) : null;
  if (!exists) {
    await db.placementDrive.create({
      data: { userId: user.id, company, role, url, keyDate: date ? new Date(`${date}T00:00:00Z`) : null },
    });
  }
  refresh();
  return { ok: true };
}

export async function setDriveStatus(id: string, status: string): Promise<ActionResult> {
  const user = await requireUser();
  if (!user) return SIGNED_OUT;
  if (!isUuid(id) || !isDriveStatus(status)) return { ok: false, error: "That change isn't valid." };
  await getDb().placementDrive.updateMany({ where: { id, userId: user.id }, data: { status } });
  refresh();
  return { ok: true };
}

export async function removeDrive(id: string): Promise<ActionResult> {
  const user = await requireUser();
  if (!user) return SIGNED_OUT;
  if (!isUuid(id)) return { ok: false, error: "That change isn't valid." };
  await getDb().placementDrive.deleteMany({ where: { id, userId: user.id } });
  refresh();
  return { ok: true };
}

export async function setTaskDone(taskKey: string, done: boolean): Promise<ActionResult> {
  const user = await requireUser();
  if (!user) return SIGNED_OUT;
  if (!isManualTaskKey(taskKey)) return { ok: false, error: "That task ticks itself when you do it." };
  const tz = validTimeZone((await cookies()).get(TIME_ZONE_COOKIE)?.value);
  const day = new Date(`${dayOf(new Date(), tz)}T00:00:00Z`);
  const db = getDb();
  const study = taskKey.startsWith("study:") ? taskKey.slice("study:".length) : null;
  if (study !== null) {
    // Planned interviews tick themselves, and nobody can tick a task from someone else's plan.
    const task = isUuid(study)
      ? await db.studyTask.findFirst({ where: { id: study, kind: { not: "interview" }, plan: { userId: user.id } }, select: { id: true } })
      : null;
    if (!task) return { ok: false, error: "That task isn't in your plan any more. Reload the page." };
  }
  if (done) {
    await ensureProfile(user);
    await db.taskCompletion.createMany({ data: [{ userId: user.id, day, taskKey }], skipDuplicates: true });
  } else {
    await db.taskCompletion.deleteMany({ where: { userId: user.id, taskKey, ...(study === null ? { day } : {}) } });
  }
  refresh();
  return { ok: true };
}
