import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Users } from "lucide-react";
import { PeerFeedback } from "@/components/peer/Feedback";
import { NotesList } from "@/components/peer/Notes";
import { PeerRoom } from "@/components/peer/PeerRoom";
import { SavedScorecard } from "@/components/peer/SavedScorecard";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Page, PageHeader, Skeleton } from "@/components/ui/page";
import { Stat } from "@/components/ui/progress";
import { getDb } from "@/lib/db";
import { COMPANY_MODES, roundLabel } from "@/lib/interview/modes";
import { candidateName, findRoom, interviewerName, MIGRATION_MESSAGE, needsMigration, requirePerson, roleOf, type PeerRoomRow } from "@/lib/peer/store";
import { interviewerStats, isPeerCode, otherRole, parseNotes, parseScorecard, type PeerRole } from "@/lib/peer/types";
import { isSpoken } from "@/lib/replay/types";

export const metadata = { title: "Peer interview · Interview Room" };

async function Room({ params }: { params: PageProps<"/peer/[code]">["params"] }) {
  await connection();
  const { code } = await params;
  if (!isPeerCode(code)) notFound();
  const person = await requirePerson();
  if (person instanceof Response) {
    if (person.status === 401) redirect(`/login?next=/peer/${code}`);
    const { error } = (await person.json()) as { error: string };
    return <EmptyState icon={<Users />} title="Peer interviews aren't available yet">{error}</EmptyState>;
  }
  const room = await findRoom(code).catch((e: unknown) => {
    if (needsMigration(e)) return "migrate" as const;
    throw e;
  });
  if (room === "migrate") return <EmptyState icon={<Users />} title="Peer interviews aren't available yet">{MIGRATION_MESSAGE}</EmptyState>;
  if (!room) notFound();

  const mine = roleOf(room, person.id);
  if (!mine && room.guestId) {
    return (
      <EmptyState icon={<Users />} title="This room is full" action={<Link href="/peer" className={buttonVariants()}>Make your own room</Link>}>
        Two people have already joined it. If you were invited, check that you&apos;re signed in with the account you used before.
      </EmptyState>
    );
  }
  const role = mine ?? otherRole(room.hostRole as PeerRole);
  if (room.session && room.session.status !== "live") {
    return role === "interviewer" ? <InterviewerResult room={room} /> : <CandidateResult room={room} />;
  }
  const isHost = room.hostId === person.id;
  const profile = await getDb().user.findUnique({ where: { id: person.id }, select: { name: true } });
  const company = COMPANY_MODES.find((c) => c.id === room.companyMode)?.label ?? room.companyMode;
  return (
    <PeerRoom
      key={code}
      code={code}
      role={role}
      name={(isHost ? room.hostName : room.guestName) || profile?.name || ""}
      partner={(isHost ? room.guestName : room.hostName) || null}
      summary={`${roundLabel(room.roundType)}, ${company} style${room.language === "hi" ? ", in Hindi" : ""}`}
    />
  );
}

const details = (code: string) => getDb().peerRoom.findUniqueOrThrow({ where: { code }, select: { scorecard: true, notes: true, privateNotes: true } });

async function CandidateResult({ room }: { room: PeerRoomRow }) {
  const { scorecard, notes } = await details(room.code);
  const interviewer = interviewerName(room);
  return (
    <>
      <PageHeader
        title={`Your interview with ${interviewer}`}
        description={roundLabel(room.roundType)}
        actions={
          <Link href={`/interview/report/${room.sessionId}`} className={buttonVariants()}>
            Open your analysis
          </Link>
        }
      />
      <PeerFeedback interviewer={interviewer} scorecard={parseScorecard(scorecard)} notes={parseNotes(notes)} />
    </>
  );
}

/** The candidate's analysis is theirs, so the interviewer gets their own scorecard, the notes and how they did at asking. */
async function InterviewerResult({ room }: { room: PeerRoomRow }) {
  const [{ scorecard, notes, privateNotes }, turns] = await Promise.all([
    details(room.code),
    getDb().turn.findMany({ where: { sessionId: room.sessionId! }, select: { speaker: true, text: true, codeSnapshot: true, boardSnapshot: true } }),
  ]);
  const candidate = candidateName(room);
  const stats = interviewerStats(turns.filter(isSpoken));
  const list = parseNotes(notes);
  return (
    <>
      <PageHeader title={`You interviewed ${candidate}`} description={roundLabel(room.roundType)} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card>
          <CardHeader>
            <CardTitle>Your scorecard</CardTitle>
            <CardDescription>{candidate} sees everything here except your private notes.</CardDescription>
          </CardHeader>
          <CardContent>
            <SavedScorecard code={room.code} candidate={candidate} initial={parseScorecard(scorecard)} privateNotes={privateNotes} />
          </CardContent>
        </Card>
        <div className="flex flex-col gap-6">
          {stats && (
            <Card>
              <CardHeader>
                <CardTitle>You as the interviewer</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <Stat label="Your share of the talking" value={stats.talkPct} unit="%" />
                <p className="text-sm text-muted-foreground">
                  {stats.talkPct > 40 ? "Leave more room: the candidate should do most of the talking." : "Good: the candidate did most of the talking."}
                </p>
                <Stat label="Questions you asked" value={stats.questions} />
                <Stat label="Your longest turn" value={stats.longestTurnWords} unit="words" />
              </CardContent>
            </Card>
          )}
          {list.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Notes</CardTitle>
              </CardHeader>
              <CardContent>
                <NotesList notes={list} />
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

export default function PeerRoomPage(props: PageProps<"/peer/[code]">) {
  return (
    <Page>
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <Room params={props.params} />
      </Suspense>
    </Page>
  );
}
