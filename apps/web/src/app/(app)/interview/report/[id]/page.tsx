import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Play } from "lucide-react";
import { InterviewReportView } from "@/components/report/InterviewReportView";
import { SavedReportLoader } from "@/components/report/ReportLoader";
import { SharePanel } from "@/components/share/SharePanel";
import { buttonVariants } from "@/components/ui/button";
import { Page, PageHeader, Skeleton } from "@/components/ui/page";
import { getDb } from "@/lib/db";
import { COMPANY_MODES, roundLabel } from "@/lib/interview/modes";
import { isUuid, savingEnabled } from "@/lib/interview/persistence";
import { loadReport } from "@/lib/report/store";
import { shareState } from "@/lib/share/store";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Interview analysis · Interview Room" };

export default function ReportPage(props: PageProps<"/interview/report/[id]">) {
  return (
    <Page>
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <SavedReport params={props.params} />
      </Suspense>
    </Page>
  );
}

/** Only the person who did the interview can open it; to anyone else it doesn't exist. */
async function SavedReport({ params }: { params: PageProps<"/interview/report/[id]">["params"] }) {
  await connection(); // per request: the Supabase client reads the clock
  const { id } = await params;
  if (!isUuid(id) || !savingEnabled()) notFound();
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user) redirect(`/login?next=/interview/report/${id}`);
  const session = await getDb().interviewSession.findFirst({
    where: { id, userId: user.id },
    select: { status: true, companyMode: true, roundType: true, persona: true, language: true, createdAt: true },
  });
  if (!session) notFound();

  const round = roundLabel(session.roundType);
  const company = COMPANY_MODES.find((c) => c.id === session.companyMode)?.label ?? session.companyMode;
  const [report, share] = await Promise.all([loadReport(id), shareState(id)]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Interview analysis"
        description={`${round}, ${company} style, ${session.persona === "stress" ? "stress interview, " : ""}${session.language === "hi" ? "in Hindi, " : ""}${session.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`}
        actions={
          <>
            {report && share && <SharePanel sessionId={id} initial={share} strengths={report.strengths} />}
            <Link href={`/interview/report/${id}/replay`} className={buttonVariants({ variant: "outline" })}>
              <Play aria-hidden /> Replay
            </Link>
            <Link href="/interview/room" className={buttonVariants()}>
              Interview again
            </Link>
          </>
        }
      />
      {report ? (
        <InterviewReportView report={report} replayHref={`/interview/report/${id}/replay`} />
      ) : session.status === "ended" ? (
        <SavedReportLoader sessionId={id} />
      ) : (
        <p className="text-muted-foreground">This interview was never finished, so there is no analysis for it.</p>
      )}
    </div>
  );
}
