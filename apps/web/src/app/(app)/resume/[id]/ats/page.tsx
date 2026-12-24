import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { AtsReport } from "@/components/resume/AtsReport";
import { buttonVariants } from "@/components/ui/button";
import { Page, PageHeader, Skeleton } from "@/components/ui/page";
import { getDb } from "@/lib/db";
import { atsView } from "@/lib/resume/ats";
import { requireResume } from "@/lib/resume/store";

export const metadata = { title: "ATS check · Interview Room" };

async function Ats({ params }: { params: PageProps<"/resume/[id]/ats">["params"] }) {
  await connection();
  const { id } = await params;
  const resume = await requireResume(id);
  if (resume instanceof Response) {
    if (resume.status === 401) redirect(`/login?next=${encodeURIComponent(`/resume/${id}/ats`)}`);
    notFound();
  }
  const file = await getDb().resumeFile.findUnique({ where: { resumeId: resume.id }, select: { data: true } });
  const view = file ? await atsView(new Uint8Array(file.data)) : null;
  return (
    <>
      <PageHeader
        title="ATS check"
        description={`What an applicant tracking system is likely to read from ${resume.fileName}. Real systems differ, so treat this as the cautious case.`}
        actions={
          <Link href={`/resume/${resume.id}`} className={buttonVariants({ variant: "outline" })}>
            Back to resume
          </Link>
        }
      />
      {view ? <AtsReport view={view} /> : <p className="text-muted-foreground">This file couldn&apos;t be read. Upload it again to check it.</p>}
    </>
  );
}

export default function AtsPage(props: PageProps<"/resume/[id]/ats">) {
  return (
    <Page>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Ats params={props.params} />
      </Suspense>
    </Page>
  );
}
