import { BookOpen, Check, MessageSquareText, Mic, PenLine, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { formatDay } from "@/lib/dashboard/dates";
import { roundLabel, topicLabel } from "@/lib/dashboard/labels";
import { WEAK_BELOW, type Skill } from "@/lib/dashboard/metrics";
import type { PlanDay, PlanProgress, StudyPlan } from "@/lib/study/progress";
import type { TaskKind } from "@/lib/study/schedule";
import { cn } from "@/lib/utils";

export function ProgressCard({ plan, progress }: { plan: StudyPlan; progress: PlanProgress }) {
  const { index, over, done, total, minutesDone, missed } = progress;
  const left = plan.days - index - 1;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{over ? "Plan finished" : `Day ${index + 1} of ${plan.days}`}</CardTitle>
        <CardDescription>
          {plan.interviewDate
            ? `Interview on ${formatDay(plan.interviewDate)}`
            : over
              ? `It ended on ${formatDay(progress.days[plan.days - 1].day)}`
              : left > 0
                ? `${left} ${left === 1 ? "day" : "days"} after today`
                : "Last day"}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-between gap-5">
        <p className="text-4xl font-semibold tracking-tight">
          {done}
          <span className="ml-1.5 text-base font-normal text-muted-foreground">of {total} tasks done</span>
        </p>
        <ProgressBar value={done} max={total} label="Plan" />
        <p className="text-sm text-muted-foreground">
          {minutesDone} minutes practised, {plan.dailyMinutes} planned a day.
          {missed.length > 0 && ` ${missed.length} ${missed.length === 1 ? "task" : "tasks"} missed.`}
        </p>
      </CardContent>
    </Card>
  );
}

/** What the plan works on and why each topic was chosen. */
export function FocusCard({ focus, scores, rounds }: { focus: string[]; scores: Skill[]; rounds: Map<string, string> }) {
  const byId = new Map(scores.map((s) => [s.id, s]));
  return (
    <Card>
      <CardHeader>
        <CardTitle>What it works on</CardTitle>
        <CardDescription>Topics averaging under {WEAK_BELOW}, then ones you haven&apos;t been scored on.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y">
          {focus.map((id) => {
            const s = byId.get(id);
            return (
              <li key={id} className="flex items-center justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">{topicLabel(id)}</span>
                  {rounds.has(id) && <span className="text-xs text-muted-foreground">{roundLabel(rounds.get(id)!)}</span>}
                </span>
                {s ? (
                  <span className="shrink-0 text-muted-foreground">
                    Average <span className="font-semibold text-foreground tabular-nums">{s.score}</span>
                  </span>
                ) : (
                  <Badge variant="outline">Not scored yet</Badge>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

const ICONS: Record<TaskKind, LucideIcon> = { interview: Mic, drill: BookOpen, question: PenLine, review: MessageSquareText };

function DayRow({ day, today }: { day: PlanDay; today: boolean }) {
  return (
    <li className="grid gap-x-6 gap-y-2 py-4 first:pt-0 last:pb-0 sm:grid-cols-[8rem_1fr]">
      <div className="flex items-baseline gap-2 text-sm sm:flex-col sm:gap-0">
        <span className="font-semibold">{today ? "Today" : formatDay(day.day, { weekday: "short", day: "numeric", month: "short" })}</span>
        <span className="text-muted-foreground">{day.minutes} min</span>
      </div>
      <ul className="flex flex-col gap-1.5 text-sm">
        {day.tasks.map((t) => {
          const Icon = t.done ? Check : ICONS[t.kind];
          return (
            <li key={t.id} className="flex items-start gap-2.5">
              <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", t.done ? "text-good" : "text-link")} />
              <span className={cn(t.done && "text-muted-foreground line-through")}>
                {t.title}
                {t.done && <span className="sr-only"> (done)</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </li>
  );
}

const SHOWN = 7;

export function DaysCard({ progress }: { progress: PlanProgress }) {
  const ahead = progress.days.filter((d) => d.index > progress.index);
  const past = progress.days.filter((d) => d.index < progress.index);
  const list = (days: PlanDay[]) => (
    <ol className="flex flex-col divide-y">
      {days.map((d) => (
        <DayRow key={d.index} day={d} today={d.index === progress.index} />
      ))}
    </ol>
  );
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>{progress.over ? "Every day" : "Days ahead"}</CardTitle>
        <CardDescription>
          {ahead.length ? "A mock interview every other day. Each topic comes back 2 days later, then 4 days after that." : progress.over ? "What you did, day by day." : "Today is the last day of the plan."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {list(ahead.slice(0, SHOWN))}
        {ahead.length > SHOWN && (
          <details className="text-sm">
            <summary className="w-fit text-muted-foreground hover:text-foreground">
              Show {ahead.length - SHOWN} more {ahead.length - SHOWN === 1 ? "day" : "days"}
            </summary>
            <div className="mt-4">{list(ahead.slice(SHOWN))}</div>
          </details>
        )}
        {past.length > 0 && (
          <details className="text-sm" open={progress.over}>
            <summary className="w-fit text-muted-foreground hover:text-foreground">Earlier days ({past.length})</summary>
            <div className="mt-4">{list(past)}</div>
          </details>
        )}
      </CardContent>
    </Card>
  );
}
