import { isDay } from "./dates";
import type { DriveStatus } from "./types";

export const DRIVE_STATUSES: DriveStatus[] = ["interested", "applied", "shortlisted", "closed"];
export const isDriveStatus = (v: unknown): v is DriveStatus => DRIVE_STATUSES.includes(v as DriveStatus);

export type DriveInput = { company: string; role: string; date: string | null; url: string | null };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Validates a drive typed in by the student. Links must be http(s), so a saved link can never run a script. */
export function parseDrive(v: Record<string, unknown>): { ok: true; drive: DriveInput } | { ok: false; error: string } {
  const company = text(v.company, 120);
  const role = text(v.role, 160);
  const date = text(v.date, 20);
  let url = text(v.url, 1000);
  if (!company) return { ok: false, error: "Add the company name." };
  if (!role) return { ok: false, error: "Add the role." };
  if (date && !isDay(date)) return { ok: false, error: "That date isn't valid." };
  if (url) {
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("scheme");
      url = parsed.href;
    } catch {
      return { ok: false, error: "That link isn't a web address." };
    }
  }
  return { ok: true, drive: { company, role, date: date || null, url: url || null } };
}
