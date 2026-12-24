import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ChevronRight, Crosshair } from "lucide-react";
import { JobForm } from "@/components/jobs/JobForm";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Page, PageHeader, Skeleton } from "@/components/ui/page";
import { Prisma } from "@/generated/prisma/client";
import { dayFormatter } from "@/lib/dashboard/time-zone";
import { getDb } from "@/lib/db";
import { jobName } from "@/lib/jobs/types";
import { requireOwner } from "@/lib/resume/store";
import { scoreTone } from "@/lib/score";

export const metadata = { title: "Job match · Interview Room" };

async function Jobs() {
  await connection();
  const owner = await requireOwner();
  if (owner instanceof Response) {
    if (owner.status === 401) redirect("/login?next=/jobs");
    const { error } = (await owner.json()) as { error: string };
    return (
      <EmptyState icon={<Crosshair />} title="Job match isn't available yet">
        {error}
      </EmptyState>
    );
  }
  const db = getDb();
  const day = await dayFormatter();
  const [resumes, jobs] = await Promise.all([
    db.resume.findMany({
      where: { userId: owner.id, parsedJson: { not: Prisma.DbNull } },
      orderBy: { version: "desc" },
      select: { id: true, fileName: true },
    }),
    db.jobDescription.findMany({
      where: { userId: owner.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, title: true, company: true, createdAt: true,
        matches: { orderBy: { createdAt: "desc" }, take: 1, select: { fitScore: true, resumeId: true } },
      },
    }),
  ]);
  return (
    <>
      {resumes.length ? (
        <JobForm resumes={resumes} />
      ) : (
        <Card>
          <CardContent>
            <EmptyState
              icon={<Crosshair />}
              title="Add your resume first"
              action={
                <Link href="/resume" className={buttonVariants()}>
                  Upload a resume
                </Link>
              }
            >
              A job is compared with what your resume shows, so it needs one that has been read.
            </EmptyState>
          </CardContent>
        </Card>
      )}
      {jobs.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Your jobs</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {jobs.map((j) => {
                const match = j.matches[0];
                return (
                  <li key={j.id}>
                    <Link
                      href={`/jobs/${j.id}${match ? `?resume=${match.resumeId}` : ""}`}
                      className="-mx-2 flex items-center gap-3 rounded-md px-2 py-3 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{jobName(j)}</span>
                        <span className="text-sm text-muted-foreground">
                          Added {day(j.createdAt)}
                        </span>
                      </span>
                      {match ? (
                        <Badge variant={scoreTone(match.fitScore)} className="text-sm tabular-nums">
                          {match.fitScore}% fit
                        </Badge>
                      ) : (
                        <span className="text-sm text-muted-foreground">Not compared yet</span>
                      )}
                      <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}
    </>
  );
}

export default function JobsPage() {
  return (
    <Page className="max-w-4xl">
      <PageHeader title="Job match" description="Paste a job description to see how your resume fits, what's missing, and practise the questions it would lead to." />
      <Suspense fallback={<Skeleton className="h-80" />}>
        <Jobs />
      </Suspense>
    </Page>
  );
}
