import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { ReplayView } from "@/components/replay/ReplayView";
import { DeleteButton } from "@/components/resume/ResumeActions";
import { buttonVariants } from "@/components/ui/button";
import { Page, PageHeader, Skeleton } from "@/components/ui/page";
import { getDb } from "@/lib/db";
import { interviewerFor } from "@/lib/interview/modes";
import { isUuid, savingEnabled } from "@/lib/interview/persistence";
import { PEER_AVATAR, peerFeedback } from "@/lib/peer/store";
import { placeAnswers, replayTurns } from "@/lib/replay/types";
import { loadReport } from "@/lib/report/store";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Interview replay · Interview Room" };

/** Only the person who did the interview can open it; to anyone else it doesn't exist. */
async function Replay({ params, searchParams }: PageProps<"/interview/report/[id]/replay">) {
  await connection();
  const { id } = await params;
  if (!isUuid(id) || !savingEnabled()) notFound();
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user) redirect(`/login?next=/interview/report/${id}/replay`);
  const session = await getDb().interviewSession.findFirst({
    where: { id, userId: user.id },
    select: {
      companyMode: true, avatarId: true, recordingPath: true, recordingOffsetMs: true,
      turns: { orderBy: { seq: "asc" }, select: { seq: true, speaker: true, text: true, startMs: true, endMs: true, codeSnapshot: true, boardSnapshot: true } },
    },
  });
  if (!session) notFound();

  const turns = replayTurns(session.turns);
  const [report, peer] = await Promise.all([loadReport(id), session.avatarId === PEER_AVATAR ? peerFeedback(id) : null]);
  const answer = Number((await searchParams).answer);
  const path = session.recordingPath;
  return (
    <>
      <PageHeader
        title="Interview replay"
        description={
          path
            ? "Click any line to jump to it. Weak answers are marked, with a stronger version next to what you said."
            : peer
              ? "Calls with another person aren't recorded, so there's no video. Weak answers are marked, with a stronger version next to what you said."
              : "This interview wasn't recorded, so there's no video. To get one, tick “Record this interview” before you join."
        }
        actions={
          <>
            <Link href={`/interview/report/${id}`} className={buttonVariants({ variant: "outline" })}>
              Back to analysis
            </Link>
            {path && (
              <DeleteButton
                label="Delete recording"
                path={`/api/interviews/${id}/recording`}
                question="Delete the video? The transcript stays."
                next={`/interview/report/${id}/replay`}
              />
            )}
          </>
        }
      />
      {turns.length ? (
        <ReplayView
          turns={turns}
          answers={placeAnswers(report?.answers ?? [], turns)}
          interviewer={peer?.interviewer ?? interviewerFor(session.companyMode)}
          recording={path ? { path, offsetMs: session.recordingOffsetMs ?? 0 } : null}
          openAt={Number.isInteger(answer) ? answer : null}
        />
      ) : (
        <p className="text-muted-foreground">Nothing was said in this interview, so there is nothing to replay.</p>
      )}
    </>
  );
}

export default function ReplayPage(props: PageProps<"/interview/report/[id]/replay">) {
  return (
    <Page>
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <Replay {...props} />
      </Suspense>
    </Page>
  );
}
