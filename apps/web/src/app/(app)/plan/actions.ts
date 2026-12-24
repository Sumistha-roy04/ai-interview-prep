"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { getDb } from "@/lib/db";
import { dayOf, TIME_ZONE_COOKIE, validTimeZone } from "@/lib/dashboard/dates";
import { parsePlanForm } from "@/lib/study/input";
import { createPlan, rebuildPlan } from "@/lib/study/store";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "../dashboard/actions";

const SIGNED_OUT: ActionResult = { ok: false, error: "Your session ended. Sign in again." };
const DUPLICATE = "P2002";

/** The signed-in student and their calendar day. Each action checks this itself, because actions can be called directly. */
async function student() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user?.email) return null;
  const tz = validTimeZone((await cookies()).get(TIME_ZONE_COOKIE)?.value);
  return { id: user.id, email: user.email, tz, today: dayOf(new Date(), tz) };
}

export async function makePlan(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const user = await student();
  if (!user) return SIGNED_OUT;
  const parsed = parsePlanForm(Object.fromEntries(form), user.today);
  if (!parsed.ok) return parsed;
  await getDb().user.upsert({ where: { id: user.id }, create: { id: user.id, email: user.email }, update: {} });
  try {
    await createPlan(user.id, parsed.settings, user.tz, user.today);
  } catch (e) {
    // Pressed twice, or in two tabs: the other request has just made the plan.
    if ((e as { code?: unknown }).code !== DUPLICATE) throw e;
  }
  refresh();
  return { ok: true };
}

export async function updatePlan(): Promise<ActionResult> {
  const user = await student();
  if (!user) return SIGNED_OUT;
  try {
    if (!(await rebuildPlan(user.id, user.tz, user.today))) return { ok: false, error: "There's no plan running to update." };
  } catch (e) {
    if ((e as { code?: unknown }).code !== DUPLICATE) throw e;
  }
  refresh();
  return { ok: true };
}
