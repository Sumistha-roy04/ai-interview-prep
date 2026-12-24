import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { CalendarCheck } from "lucide-react";
import { TaskList } from "@/components/dashboard/task-list";
import { TimeZoneSync } from "@/components/dashboard/time-zone";
import { PlanForm } from "@/components/plan/PlanForm";
import { CompanyDetail, CompanyScores } from "@/components/plan/readiness";
import { DaysCard, FocusCard, ProgressCard } from "@/components/plan/schedule";
import { UpdatePlan } from "@/components/plan/UpdatePlan";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Page, PageHeader, Skeleton } from "@/components/ui/page";
import { addDays, dayOf, daysBetween, TIME_ZONE_COOKIE, validTimeZone } from "@/lib/dashboard/dates";
import { loadDashboard } from "@/lib/dashboard/load";
import { scored, topicScores } from "@/lib/dashboard/metrics";
import { modeFor, nearestDrive } from "@/lib/dashboard/plan";
import { isCompanyMode } from "@/lib/interview/modes";
import { planProgress } from "@/lib/study/progress";
import { companyReadiness, TARGETS } from "@/lib/study/readiness";
import { loadPlan } from "@/lib/study/store";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Study plan · Interview Room" };

function Unavailable({ children }: { children: React.ReactNode }) {
  return (
    <Card>
      <CardContent>
        <EmptyState icon={<CalendarCheck />} title="Study plans aren't available yet">
          {children}
        </EmptyState>
      </CardContent>
    </Card>
  );
}

async function Plan() {
  await connection();
  const supabase = await createClient();
  if (!supabase) return <Unavailable>Sign-in isn&apos;t set up yet, so there&apos;s no account to keep a plan in.</Unavailable>;
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/plan");
  if (!process.env.DATABASE_URL) return <Unavailable>The database isn&apos;t set up yet, so a plan can&apos;t be saved.</Unavailable>;

  const savedZone = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  const tz = validTimeZone(savedZone);
  const today = dayOf(new Date(), tz);
  const [{ interviews, questions, drives, completions }, plan] = await Promise.all([loadDashboard(data.user.id, tz), loadPlan(data.user.id)]);
  if (plan === "not_migrated") {
    return (
      <Unavailable>
        They need the latest database update. Run <code>npm run db:migrate</code> in <code>apps/web</code>, then reload.
      </Unavailable>
    );
  }
  if (!questions.length) {
    return (
      <Unavailable>
        The question bank is empty. Run <code>npm run db:seed</code> in <code>apps/web</code>, then reload.
      </Unavailable>
    );
  }

  const drive = nearestDrive(drives ?? [], addDays(today, 1));
  const suggested = drive ? modeFor(drive.company) : (scored(interviews)[0]?.company ?? "google");
  const defaults = {
    company: plan?.company ?? (isCompanyMode(suggested) ? suggested : "google"),
    minutes: plan?.dailyMinutes ?? 30,
    date: drive?.date ?? null,
  };
  const tomorrow = addDays(today, 1);

  if (!plan) {
    return (
      <div className="stagger flex flex-col gap-6">
        <TimeZoneSync current={savedZone ?? null} />
        <Card>
          <CardHeader>
            <CardTitle>Make your plan</CardTitle>
            <CardDescription>
              {scored(interviews).length
                ? "It starts with the topics you've scored lowest on, then covers ones you haven't tried."
                : "You have no scored interviews yet, so it starts with the topics this company asks about most. Update it once you have a score."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PlanForm defaults={defaults} tomorrow={tomorrow} />
          </CardContent>
        </Card>
        <CompanyScores companies={TARGETS.map((c) => companyReadiness(interviews, c))} />
      </div>
    );
  }

  const progress = planProgress(plan, interviews, new Set(completions.map((c) => c.taskKey)), today);
  const rounds = new Map(questions.map((q) => [q.topic, q.round]));
  const left = progress.today.filter((t) => !t.done).length;
  const beyond = plan.interviewDate !== null && daysBetween(addDays(plan.startDay, plan.days), plan.interviewDate) > 0;
  const reasons = [
    progress.newScores > 0 && `${progress.newScores} ${progress.newScores === 1 ? "interview has" : "interviews have"} been scored since this was planned.`,
    progress.missed.length > 0 && `${progress.missed.length} earlier ${progress.missed.length === 1 ? "task wasn't" : "tasks weren't"} done.`,
  ].filter((r): r is string => r !== false);

  return (
    <div className="stagger flex flex-col gap-6">
      <TimeZoneSync current={savedZone ?? null} />
      {!progress.over && reasons.length > 0 && (
        <UpdatePlan reason={`${reasons.join(" ")} Updating plans today and the days ahead again from your latest scores. What you've finished stays.`} />
      )}
      {progress.over && (
        <Card>
          <CardHeader>
            <CardTitle>Make the next plan</CardTitle>
            <CardDescription>This one has ended. The next starts from your latest scores.</CardDescription>
          </CardHeader>
          <CardContent>
            <PlanForm defaults={defaults} tomorrow={tomorrow} replaces />
          </CardContent>
        </Card>
      )}
      <div className="grid items-stretch gap-6 lg:grid-cols-3">
        {!progress.over && (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Today</CardTitle>
              <CardDescription>
                {left === 0 ? "All done for today." : `${left} of ${progress.today.length} left. Interviews tick themselves, the rest you tick.`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TaskList tasks={progress.today} />
            </CardContent>
          </Card>
        )}
        <ProgressCard plan={plan} progress={progress} />
        {progress.over && <CompanyDetail readiness={companyReadiness(interviews, plan.company)} />}
      </div>
      {!progress.over && progress.missed.length > 0 && (
        <Card>
          <CardContent>
            <details>
              <summary className="w-fit text-sm font-medium">Catch up on {progress.missed.length} from earlier days</summary>
              <div className="mt-4">
                <TaskList tasks={progress.missed} />
              </div>
            </details>
          </CardContent>
        </Card>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <DaysCard progress={progress} />
        <FocusCard focus={plan.focus} scores={topicScores(interviews)} rounds={rounds} />
      </div>
      {!progress.over && (
        <>
          <div className="grid gap-6">
            <CompanyDetail readiness={companyReadiness(interviews, plan.company)} />
          </div>
          <Card>
            <CardContent>
              <details>
                <summary className="w-fit text-sm font-medium">Change company, time or dates</summary>
                <div className="mt-4 flex flex-col gap-4">
                  {beyond && (
                    <p className="text-sm text-muted-foreground">This plan stops before your interview. Make a new one when it ends to cover the rest.</p>
                  )}
                  <PlanForm defaults={{ ...defaults, date: plan.interviewDate }} tomorrow={tomorrow} replaces />
                </div>
              </details>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function Loading() {
  return (
    <div className="grid gap-6 lg:grid-cols-3" role="status" aria-label="Loading your study plan">
      <Skeleton className="h-80 lg:col-span-2" />
      <Skeleton className="h-80" />
      <Skeleton className="h-96 lg:col-span-2" />
      <Skeleton className="h-96" />
    </div>
  );
}

export default function PlanPage() {
  return (
    <Page>
      <PageHeader title="Study plan" description="A little every day, aimed at the topics you score lowest on." />
      <Suspense fallback={<Loading />}>
        <Plan />
      </Suspense>
    </Page>
  );
}
