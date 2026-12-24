import { addDays, daysBetween, isDay } from "@/lib/dashboard/dates";
import { isCompanyMode, type CompanyMode } from "@/lib/interview/modes";
import { DAILY_MINUTES, MAX_DAYS, PLAN_LENGTHS } from "./schedule";

export type PlanSettings = { company: CompanyMode; minutes: number; days: number; interviewDate: string | null };

/** Reads the setup form. With an interview date the plan runs up to the day before it, or 4 weeks if that's further off. */
export function parsePlanForm(form: Record<string, unknown>, today: string): { ok: true; settings: PlanSettings } | { ok: false; error: string } {
  const minutes = Number(form.minutes);
  if (!isCompanyMode(form.company)) return { ok: false, error: "Choose a company." };
  if (!(DAILY_MINUTES as readonly number[]).includes(minutes)) return { ok: false, error: "Choose how long you can practise each day." };
  if (form.date) {
    if (!isDay(form.date)) return { ok: false, error: "That interview date isn't a real date." };
    if (form.date <= today) return { ok: false, error: "The interview date has to be after today." };
    if (form.date > addDays(today, 365)) return { ok: false, error: "The interview date has to be within a year." };
    return { ok: true, settings: { company: form.company, minutes, days: Math.min(MAX_DAYS, daysBetween(today, form.date)), interviewDate: form.date } };
  }
  const days = Number(form.days);
  if (!(PLAN_LENGTHS as readonly number[]).includes(days)) return { ok: false, error: "Choose how long the plan should be." };
  return { ok: true, settings: { company: form.company, minutes, days, interviewDate: null } };
}
