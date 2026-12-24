import Link from "next/link";
import { ArrowRight, Flame } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ProgressBar, ScoreRing } from "@/components/ui/progress";
import { formatDay } from "@/lib/dashboard/dates";
import type { Readiness, Streak } from "@/lib/dashboard/metrics";
import { cn } from "@/lib/utils";

export function ReadinessCard({ readiness, practised, startHref }: { readiness: Readiness | null; practised: number; startHref: string }) {
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Interview readiness</CardTitle>
        <CardDescription>
          {readiness
            ? readiness.early
              ? `An early estimate from ${readiness.basedOn} scored ${readiness.basedOn === 1 ? "interview" : "interviews"}. It steadies after 3.`
              : `Based on ${readiness.basedOn} scored interviews and your recent practice.`
            : practised > 0
              ? "None of your saved interviews has a score yet."
              : "Your score appears after your first scored interview."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col items-center gap-6 sm:flex-row sm:gap-8">
        <ScoreRing value={readiness?.score ?? null} label="Interview readiness" size={168} />
        {readiness ? (
          <ul className="flex w-full min-w-0 flex-1 flex-col gap-4">
            {readiness.parts.map((p) => (
              <li key={p.id} className="flex flex-col gap-1">
                <ProgressBar
                  value={p.value}
                  valueText={`${p.value}`}
                  label={
                    <>
                      {p.label} <span className="text-muted-foreground">({Math.round(p.weight * 100)}% of the score)</span>
                    </>
                  }
                />
                <span className="text-xs text-muted-foreground">{p.detail}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-start gap-4 text-sm">
            <p className="max-w-[48ch] text-muted-foreground">
              Out of 100: 70% from your recent interview scores, 15% from trying different rounds and 15% from practising regularly.
            </p>
            <Link href={startHref} className={buttonVariants({ variant: "outline" })}>
              Go to today&apos;s interview <ArrowRight aria-hidden />
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function StreakCard({ streak }: { streak: Streak }) {
  const { current, best, practisedToday, week } = streak;
  const note =
    current === 0
      ? "Answer an interview question or finish a task today to start a streak."
      : practisedToday
        ? "You've practised today."
        : "Practise today to keep it going.";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Daily streak</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-between gap-5">
        <div className="flex items-center gap-3">
          <Flame aria-hidden className={cn("size-10", current > 0 ? "text-link" : "text-muted-foreground")} />
          <p className="text-4xl font-semibold tracking-tight">
            {current}
            <span className="ml-1.5 text-base font-normal text-muted-foreground">{current === 1 ? "day" : "days"}</span>
          </p>
        </div>
        <p className="text-sm text-muted-foreground">
          {note}
          {best > current && ` Your best is ${best} ${best === 1 ? "day" : "days"}.`}
        </p>
        <ol className="grid grid-cols-7 gap-1.5" aria-label="Last 7 days">
          {week.map((d) => (
            <li key={d.day} className="flex flex-col items-center gap-1.5 text-xs text-muted-foreground">
              <span
                className={cn("h-8 w-full rounded-md border", d.active ? "border-transparent bg-chart-1" : "bg-muted")}
                title={`${formatDay(d.day)}: ${d.active ? "practised" : "no practice"}`}
              />
              <span aria-hidden>{formatDay(d.day, { weekday: "narrow" })}</span>
              <span className="sr-only">
                {formatDay(d.day)}: {d.active ? "practised" : "no practice"}
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
