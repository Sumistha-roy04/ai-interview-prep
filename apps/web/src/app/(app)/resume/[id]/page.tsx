import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Gauge, ScanText } from "lucide-react";
import { StartDraft } from "@/components/builder/StartDraft";
import { DeleteButton, ReadResumeButton } from "@/components/resume/ResumeActions";
import { ProfileView, WeakLines } from "@/components/resume/ProfileView";
import { QuestionStudio } from "@/components/resume/QuestionStudio";
import { ResumePreview } from "@/components/resume/ResumePreview";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, Page, PageHeader, Skeleton } from "@/components/ui/page";
import { asProfile, listQuestions, requireResume } from "@/lib/resume/store";

export const metadata = { title: "Your resume · Interview Room" };

async function Resume({ params }: { params: PageProps<"/resume/[id]">["params"] }) {
  await connection();
  const { id } = await params;
  const resume = await requireResume(id);
  if (resume instanceof Response) {
    if (resume.status === 401) redirect(`/login?next=${encodeURIComponent(`/resume/${id}`)}`);
    notFound();
  }
  const profile = asProfile(resume.parsedJson);
  const truncated = Boolean((resume.parsedJson as { truncated?: boolean } | null)?.truncated);
  const questions = profile ? await listQuestions(resume.id) : [];
  return (
    <>
      <PageHeader
        title={<span className="break-words">{resume.fileName}</span>}
        description={truncated ? "This resume is long, so only about the first two pages were read." : undefined}
        actions={
          <>
            {profile && (
              <>
                <Link href={`/resume/${resume.id}/review`} className={buttonVariants({ variant: "outline" })}>
                  <Gauge aria-hidden /> Score and rewrite
                </Link>
                <StartDraft resumeId={resume.id} label="Edit in the builder" />
              </>
            )}
            <Link href={`/resume/${resume.id}/ats`} className={buttonVariants({ variant: "outline" })}>
              <ScanText aria-hidden /> ATS check
            </Link>
            <DeleteButton path={`/api/resumes/${resume.id}`} question="Delete this resume, its questions and job matches?" next="/resume" />
          </>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="order-2 lg:sticky lg:top-6 lg:order-1">
          <ResumePreview id={resume.id} fileName={resume.fileName} text={resume.parsedText ?? ""} />
        </div>
        <div className="order-1 flex min-w-0 flex-col gap-6 lg:order-2">
          {profile ? (
            <>
              <QuestionStudio resumeId={resume.id} initial={questions} />
              <WeakLines claims={profile.claims} />
              <ProfileView profile={profile} />
            </>
          ) : (
            <Card>
              <CardContent>
                <EmptyState title="Your resume is saved but hasn't been read yet" action={<ReadResumeButton id={resume.id} />}>
                  Reading it finds your projects and skills, and the lines an interviewer will push on.
                </EmptyState>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

export default function ResumeDetailPage(props: PageProps<"/resume/[id]">) {
  return (
    <Page>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Resume params={props.params} />
      </Suspense>
    </Page>
  );
}
