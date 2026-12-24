import { Suspense } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ArrowRight, ChartLine } from "lucide-react";
import {
  CommunicationCard,
  RecentCard,
  RecommendationsCard,
  TechnicalCard,
  WeaknessCard,
  WeeklyCard,
} from "@/components/dashboard/insight-cards";
import { ReadinessCard, StreakCard } from "@/components/dashboard/overview-cards";
import { PlacementCard } from "@/components/dashboard/placement-card";
import { TaskList } from "@/components/dashboard/task-list";
import { TimeZoneSync } from "@/components/dashboard/time-zone";
import { CompanyScores } from "@/components/plan/readiness";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Page, PageHeader, Skeleton } from "@/components/ui/page";
import { dayOf, TIME_ZONE_COOKIE, validTimeZone } from "@/lib/dashboard/dates";
import { loadDashboard } from "@/lib/dashboard/load";
import { activeDays, communicationSkills, readiness, scored, speech, streak, technicalSkills, weaknesses, weekly } from "@/lib/dashboard/metrics";
import { driveTask, recommendations, todaysTasks, type Task } from "@/lib/dashboard/plan";
import { planProgress } from "@/lib/study/progress";
import { companyReadiness, TARGETS } from "@/lib/study/readiness";
import { loadPlan } from "@/lib/study/store";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Dashboard · Interview Room" };

const row = "grid items-stretch gap-6 lg:grid-cols-2";

function NotSetUp({ children }: { children: React.ReactNode }) {
  return (
    <Card>
      <CardContent>
        <EmptyState icon={<ChartLine />} title="Your dashboard isn't connected yet">
          {children}
        </EmptyState>
      </CardContent>
    </Card>
  );
}

async function Overview() {
  // Per-request: the Supabase client reads the clock (token expiry), which can't run while prerendering.
  await connection();
  const supabase = await createClient();
  if (!supabase) return <NotSetUp>Sign-in isn&apos;t set up yet, so interviews can&apos;t be linked to an account.</NotSetUp>;
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/dashboard");
  if (!process.env.DATABASE_URL) return <NotSetUp>The database isn&apos;t set up yet, so interviews aren&apos;t being saved.</NotSetUp>;

  const savedZone = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  const tz = validTimeZone(savedZone);
  const today = dayOf(new Date(), tz);
  const [{ interviews, drives, questions, completions, targetCompanies }, saved] = await Promise.all([
    loadDashboard(data.user.id, tz),
    loadPlan(data.user.id),
  ]);

  const practised = interviews.filter((i) => i.answersGiven > 0).length;
  const plan = saved && saved !== "not_migrated" ? saved : null;
  const progress = plan && planProgress(plan, interviews, new Set(completions.map((c) => c.taskKey)), today);
  const active = plan && progress && !progress.over && progress.today.length > 0 ? { plan, progress } : null;
  let tasks: Task[];
  if (active) {
    // One list a day: the study plan's, plus a drive that's close.
    const doneToday = interviews.filter((i) => i.day === today && i.answersGiven > 0);
    const planned = active.plan.tasks.find((t) => t.day === active.progress.index && t.kind === "interview");
    const drive = driveTask(drives ?? [], doneToday, today, planned?.round ?? null);
    tasks = [...active.progress.today, ...(drive ? [drive] : [])];
  } else {
    const completed = new Set(completions.filter((c) => c.day === today).map((c) => c.taskKey));
    tasks = todaysTasks({ interviews, drives: drives ?? [], questions, completed, today });
  }
  const left = tasks.filter((t) => !t.done).length;
  const communication = communicationSkills(interviews);

  const tasksCard = (
    <Card>
      <CardHeader>
        <CardTitle>Today&apos;s tasks</CardTitle>
        <CardDescription>
          {active && `Day ${active.progress.index + 1} of ${active.plan.days} in your study plan. `}
          {left === 0 ? "All done for today." : `${left} of ${tasks.length} left`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <TaskList tasks={tasks} />
        <Link href="/plan" className="mt-4 flex w-fit items-center gap-1.5 text-sm font-medium text-link hover:underline">
          {active ? "See the whole plan" : "Make a study plan"} <ArrowRight aria-hidden className="size-4" />
        </Link>
      </CardContent>
    </Card>
  );
  const placementCard = <PlacementCard drives={drives} targets={targetCompanies} today={today} />;

  return (
    <div className="stagger flex flex-col gap-6">
      <TimeZoneSync current={savedZone ?? null} />
      <div className="grid items-stretch gap-6 lg:grid-cols-3">
        <ReadinessCard readiness={readiness(interviews, today)} practised={practised} startHref={tasks.find((t) => t.href)?.href ?? "/interview/room"} />
        <StreakCard streak={streak(activeDays(interviews, completions.map((c) => c.day)), today)} />
      </div>
      {scored(interviews).length === 0 ? (
        // One honest note instead of six empty panels.
        <>
          <div className={row}>
            {tasksCard}
            {placementCard}
          </div>
          {practised > 0 && <RecentCard interviews={interviews} today={today} />}
          <Card>
            <CardContent>
              <EmptyState icon={<ChartLine />} title="The rest fills in as you practise">
                After your first scored interview you&apos;ll see technical and communication skills, weak spots,
                recommendations and a weekly graph here. Everything comes from your own answers.
              </EmptyState>
            </CardContent>
          </Card>
        </>
      ) : (
        <>
          <div className="grid items-stretch gap-6 lg:grid-cols-3">
            <WeeklyCard weeks={weekly(interviews, today)} />
            {tasksCard}
          </div>
          <CompanyScores companies={TARGETS.map((c) => companyReadiness(interviews, c))} />
          <div className={row}>
            <TechnicalCard skills={technicalSkills(interviews)} />
            <CommunicationCard skills={communication.skills} overall={communication.overall} speech={speech(interviews)} />
          </div>
          <div className={row}>
            <WeaknessCard weaknesses={weaknesses(interviews)} answers={scored(interviews).reduce((n, i) => n + i.answers.length, 0)} />
            <RecommendationsCard items={recommendations(interviews, today)} />
          </div>
          <div className={row}>
            <RecentCard interviews={interviews} today={today} />
            {placementCard}
          </div>
        </>
      )}
    </div>
  );
}

function Loading() {
  return (
    <div className="grid gap-6 lg:grid-cols-3" role="status" aria-label="Loading your dashboard">
      <Skeleton className="h-72 lg:col-span-2" />
      <Skeleton className="h-72" />
      <Skeleton className="h-80 lg:col-span-2" />
      <Skeleton className="h-80" />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Page>
      <PageHeader
        title="Dashboard"
        description="Where you stand and what to do next, from your own interviews."
        actions={
          <Link href="/interview/room" className={buttonVariants()}>
            Start an interview <ArrowRight aria-hidden />
          </Link>
        }
      />
      <Suspense fallback={<Loading />}>
        <Overview />
      </Suspense>
    </Page>
  );
}
