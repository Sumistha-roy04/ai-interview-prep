import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { MatchButton, ResumePicker } from "@/components/jobs/JobActions";
import { MatchView } from "@/components/jobs/MatchView";
import { QuestionStudio } from "@/components/resume/QuestionStudio";
import { DeleteButton } from "@/components/resume/ResumeActions";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, Page, PageHeader, Skeleton } from "@/components/ui/page";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { loadMatch, requireJob } from "@/lib/jobs/store";
import { jobName } from "@/lib/jobs/types";
import { listQuestions } from "@/lib/resume/store";

export const metadata = { title: "Job match · Interview Room" };

async function Job({ params, searchParams }: PageProps<"/jobs/[id]">) {
  await connection();
  const { id } = await params;
  const job = await requireJob(id);
  if (job instanceof Response) {
    if (job.status === 401) redirect(`/login?next=${encodeURIComponent(`/jobs/${id}`)}`);
    notFound();
  }
  const resumes = await getDb().resume.findMany({
    where: { userId: job.userId, parsedJson: { not: Prisma.DbNull } },
    orderBy: { version: "desc" },
    select: { id: true, fileName: true },
  });
  const wanted = (await searchParams).resume;
  const resume = resumes.find((r) => r.id === wanted) ?? resumes[0];
  const match = resume ? await loadMatch(job.id, resume.id) : null;
  const questions = resume && match ? await listQuestions(resume.id, job.id) : [];
  return (
    <>
      <PageHeader
        title={<span className="break-words">{jobName(job)}</span>}
        actions={<DeleteButton path={`/api/jobs/${job.id}`} question="Delete this job and its questions?" next="/jobs" />}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          {!resume ? (
            <Card>
              <CardContent>
                <EmptyState title="Add your resume first" action={<Link href="/resume" className={buttonVariants()}>Upload a resume</Link>}>
                  This job is saved. It needs a resume to be compared with.
                </EmptyState>
              </CardContent>
            </Card>
          ) : match ? (
            <MatchView match={match} />
          ) : (
            <Card>
              <CardContent>
                <EmptyState title={`Not compared with ${resume.fileName} yet`} action={<MatchButton key={resume.id} jobId={job.id} resumeId={resume.id} />}>
                  Checking finds what the job asks for and what your resume shows for each point.
                </EmptyState>
              </CardContent>
            </Card>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          {resume && resumes.length > 1 && <ResumePicker jobId={job.id} resumes={resumes} value={resume.id} />}
          {resume && match && <QuestionStudio key={resume.id} resumeId={resume.id} jobId={job.id} initial={questions} />}
          <details className="rounded-xl border bg-card px-5 py-4 text-sm">
            <summary className="cursor-pointer font-semibold">The job description</summary>
            <p className="mt-3 max-h-96 overflow-auto leading-relaxed whitespace-pre-wrap text-muted-foreground">{job.rawText}</p>
          </details>
        </div>
      </div>
    </>
  );
}

export default function JobPage(props: PageProps<"/jobs/[id]">) {
  return (
    <Page>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Job {...props} />
      </Suspense>
    </Page>
  );
}
