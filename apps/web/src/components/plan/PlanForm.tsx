"use client";

import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import { makePlan } from "@/app/(app)/plan/actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Segmented, Select } from "@/components/ui/form";
import { COMPANY_MODES, type CompanyMode } from "@/lib/interview/modes";
import { DAILY_MINUTES, MAX_DAYS, PLAN_LENGTHS } from "@/lib/study/schedule";

export type PlanDefaults = { company: CompanyMode; minutes: number; date: string | null };

export function PlanForm({ defaults, tomorrow, replaces }: { defaults: PlanDefaults; tomorrow: string; replaces?: boolean }) {
  const [result, submit, pending] = useActionState(makePlan, null);
  const [company, setCompany] = useState<CompanyMode>(defaults.company);
  const [minutes, setMinutes] = useState(defaults.minutes);
  const [date, setDate] = useState(defaults.date ?? "");
  const [days, setDays] = useState<number>(PLAN_LENGTHS[1]);
  return (
    <form action={submit} className="flex flex-col gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Company">
          <Select name="company" value={company} onChange={(e) => setCompany(e.target.value as CompanyMode)}>
            {COMPANY_MODES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id === "general" ? "Any company" : c.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Interview date, if you have one">
          <Input type="date" name="date" min={tomorrow} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Segmented
          label="Time each day"
          name="minutes"
          value={minutes}
          onChange={setMinutes}
          options={DAILY_MINUTES.map((m) => ({ value: m, label: `${m} min` }))}
        />
        {date ? (
          <p className="self-end pb-2.5 text-sm text-muted-foreground">
            The plan runs up to the day before, or for {MAX_DAYS / 7} weeks if that&apos;s further away.
          </p>
        ) : (
          <Segmented
            label="Length"
            name="days"
            value={days}
            onChange={setDays}
            options={PLAN_LENGTHS.map((d) => ({ value: d, label: d === 7 ? "1 week" : `${d / 7} weeks` }))}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 aria-hidden className="animate-spin" />}
          {replaces ? "Replace my plan" : "Make my plan"}
        </Button>
        {replaces && <p className="text-sm text-muted-foreground">Your streak is kept. The current plan and its ticks are removed.</p>}
      </div>
      {result?.error && (
        <p role="alert" className="text-sm text-bad">
          {result.error}
        </p>
      )}
    </form>
  );
}
