import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { ReadResumeButton } from "@/components/resume/ResumeActions";
import { ReviewButton, ReviewView } from "@/components/resume/ReviewView";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, Page, PageHeader, Skeleton } from "@/components/ui/page";
import { loadReview } from "@/lib/builder/store";
import { asProfile, requireResume } from "@/lib/resume/store";

export const metadata = { title: "Resume score · Interview Room" };

async function Review({ params }: { params: PageProps<"/resume/[id]/review">["params"] }) {
  await connection();
  const { id } = await params;
  const resume = await requireResume(id);
  if (resume instanceof Response) {
    if (resume.status === 401) redirect(`/login?next=${encodeURIComponent(`/resume/${id}/review`)}`);
    notFound();
  }
  const profile = asProfile(resume.parsedJson);
  const review = profile ? await loadReview(resume.id) : null;
  return (
    <>
      <PageHeader
        title="Resume score"
        description={`How strong ${resume.fileName} reads to a recruiter for early software roles. The scale is our own, so use it to find weak spots and to compare versions.`}
        actions={
          <Link href={`/resume/${resume.id}`} className={buttonVariants({ variant: "outline" })}>
            Back to resume
          </Link>
        }
      />
      {review ? (
        <ReviewView resumeId={resume.id} review={review} />
      ) : (
        <Card>
          <CardContent>
            {profile ? (
              <EmptyState title="Get a score and better wording" action={<ReviewButton resumeId={resume.id} />}>
                Every line under your projects and experience gets checked for impact, numbers and wording. Weak ones come back
                rewritten, using only what your resume already says.
              </EmptyState>
            ) : (
              <EmptyState title="This resume hasn't been read yet" action={<ReadResumeButton id={resume.id} />}>
                It has to be read once before it can be scored.
              </EmptyState>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}

export default function ReviewPage(props: PageProps<"/resume/[id]/review">) {
  return (
    <Page>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Review params={props.params} />
      </Suspense>
    </Page>
  );
}
