import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { ResumeBuilder } from "@/components/builder/ResumeBuilder";
import { DeleteButton } from "@/components/resume/ResumeActions";
import { Page, PageHeader, Skeleton } from "@/components/ui/page";
import { loadRewrites, requireDraft } from "@/lib/builder/store";

export const metadata = { title: "Resume builder · Interview Room" };

async function Builder({ params }: { params: PageProps<"/resume/builder/[id]">["params"] }) {
  await connection();
  const { id } = await params;
  const row = await requireDraft(id);
  if (row instanceof Response) {
    if (row.status === 401) redirect(`/login?next=${encodeURIComponent(`/resume/builder/${id}`)}`);
    notFound();
  }
  return (
    <>
      <PageHeader
        title="Resume builder"
        description={
          row.resume
            ? `Filled in from ${row.resume.fileName}. Long lines may have been shortened when it was read, so check them against your original.`
            : "One column, plain headings and real text, so tracking systems read it correctly."
        }
        actions={<DeleteButton path={`/api/resume-drafts/${row.id}`} question="Delete this resume from the builder?" next="/resume" />}
      />
      <ResumeBuilder key={row.id} id={row.id} initial={row.draft} initialTitle={row.title} rewrites={await loadRewrites(row.resumeId)} />
    </>
  );
}

export default function BuilderPage(props: PageProps<"/resume/builder/[id]">) {
  return (
    <Page>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Builder params={props.params} />
      </Suspense>
    </Page>
  );
}
