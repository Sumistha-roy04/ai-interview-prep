"use client";

import { startTransition, useActionState, useState, useTransition } from "react";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { addDrive, removeDrive, setDriveStatus, type ActionResult } from "@/app/(app)/dashboard/actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { formatDay, relativeDay } from "@/lib/dashboard/dates";
import type { Opening } from "@/lib/dashboard/openings";
import type { Drive, DriveStatus } from "@/lib/dashboard/types";
import { cn } from "@/lib/utils";

const STATUS: Record<DriveStatus, string> = {
  interested: "Interested",
  applied: "Applied",
  shortlisted: "Shortlisted",
  closed: "Closed",
};
const NOT_SAVED: ActionResult = { ok: false, error: "That didn't save. Check your connection and try again." };

/** Runs one server change at a time and keeps the message if it fails. */
function useChange() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (work: () => Promise<ActionResult>) =>
    start(async () => {
      setError(null);
      const res = await work().catch(() => NOT_SAVED);
      if (!res.ok) setError(res.error ?? NOT_SAVED.error!);
    });
  return { pending, error, run };
}

const ErrorText = ({ children }: { children: React.ReactNode }) => (
  <p role="alert" className="text-sm text-bad">
    {children}
  </p>
);

export function DriveList({ drives, today }: { drives: Drive[]; today: string }) {
  const { pending, error, run } = useChange();
  return (
    <>
      <ul className={cn("flex flex-col divide-y transition-opacity", pending && "opacity-60")}>
        {drives.map((d) => (
          <li key={d.id} className="flex items-center gap-2 py-3 first:pt-0 last:pb-0">
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium break-words">
                {d.company}
                {d.url && (
                  <a
                    href={d.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open the ${d.company} link`}
                    className="ml-1.5 inline-flex p-1 align-middle text-link"
                  >
                    <ExternalLink aria-hidden className="size-4" />
                  </a>
                )}
              </span>
              <span className="text-sm break-words text-muted-foreground">{d.role}</span>
              <span className="text-xs text-muted-foreground">
                {d.date
                  ? `${formatDay(d.date, { day: "numeric", month: "short", year: "numeric" })}, ${relativeDay(d.date, today)}`
                  : "No date yet"}
              </span>
            </div>
            <Select
              aria-label={`Status for ${d.company}`}
              className="w-32 shrink-0"
              value={d.status}
              disabled={pending}
              onChange={(e) => {
                const status = e.target.value;
                run(() => setDriveStatus(d.id, status));
              }}
            >
              {Object.entries(STATUS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </Select>
            <Button
              variant="ghost"
              size="icon"
              type="button"
              disabled={pending}
              aria-label={`Remove ${d.company}`}
              onClick={() => run(() => removeDrive(d.id))}
            >
              <Trash2 aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      {error && <ErrorText>{error}</ErrorText>}
    </>
  );
}

export function AddDrive() {
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState(async (prev: ActionResult | null, form: FormData) => {
    const res = await addDrive(prev, form).catch(() => NOT_SAVED);
    if (res.ok) setOpen(false);
    return res;
  }, null);
  if (!open) {
    return (
      <Button variant="outline" type="button" className="w-fit" onClick={() => setOpen(true)}>
        <Plus aria-hidden /> Add an opportunity
      </Button>
    );
  }
  return (
    // onSubmit rather than `action`, which would clear what was typed when the server refuses it.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        startTransition(() => submit(form));
      }}
      className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2"
    >
      <Field label="Company">
        <Input name="company" required maxLength={120} autoFocus />
      </Field>
      <Field label="Role">
        <Input name="role" required maxLength={160} />
      </Field>
      <Field label="Next date" hint="Deadline, test or interview">
        <Input name="date" type="date" />
      </Field>
      <Field label="Link" hint="Optional">
        <Input name="url" inputMode="url" maxLength={1000} />
      </Field>
      {state?.error && (
        <div className="sm:col-span-2">
          <ErrorText>{state.error}</ErrorText>
        </div>
      )}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function OpeningList({ openings, tracked, canTrack }: { openings: Opening[]; tracked: string[]; canTrack: boolean }) {
  const { pending, error, run } = useChange();
  const track = (o: Opening) => {
    const form = new FormData();
    form.set("company", o.company);
    form.set("role", o.role);
    form.set("url", o.url);
    run(() => addDrive(null, form));
  };
  return (
    <>
      <ul className="flex flex-col divide-y">
        {openings.map((o) => (
          <li key={o.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
            <div className="flex min-w-0 flex-1 flex-col">
              <a href={o.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium break-words hover:underline">
                {o.role} <ExternalLink aria-hidden className="ml-0.5 inline size-3.5 text-link" />
              </a>
              <span className="text-xs text-muted-foreground">
                {o.company}, {o.location}
              </span>
            </div>
            {canTrack &&
              (tracked.includes(o.url) ? (
                <span className="text-sm text-muted-foreground">Tracking</span>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  disabled={pending}
                  aria-label={`Track ${o.role} at ${o.company}`}
                  onClick={() => track(o)}
                >
                  Track
                </Button>
              ))}
          </li>
        ))}
      </ul>
      {error && <ErrorText>{error}</ErrorText>}
    </>
  );
}
