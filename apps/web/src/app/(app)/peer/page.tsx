import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ChevronRight, Users } from "lucide-react";
import { PeerSetup } from "@/components/peer/PeerSetup";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Page, PageHeader, Skeleton } from "@/components/ui/page";
import { dayFormatter } from "@/lib/dashboard/time-zone";
import { getDb } from "@/lib/db";
import { roundLabel } from "@/lib/interview/modes";
import { MIGRATION_MESSAGE, needsMigration, requirePerson, roleOf } from "@/lib/peer/store";

export const metadata = { title: "Peer interview · Interview Room" };

const loadRooms = (userId: string) =>
  getDb().peerRoom.findMany({
    where: { OR: [{ hostId: userId }, { guestId: userId }] },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      code: true, hostId: true, guestId: true, hostRole: true, hostName: true, guestName: true, roundType: true, createdAt: true, scorecard: true,
      session: { select: { status: true } },
    },
  });

async function Peer() {
  await connection();
  const person = await requirePerson();
  if (person instanceof Response) {
    if (person.status === 401) redirect("/login?next=/peer");
    const { error } = (await person.json()) as { error: string };
    return <EmptyState icon={<Users />} title="Peer interviews aren't available yet">{error}</EmptyState>;
  }
  const rooms = await loadRooms(person.id).catch((e: unknown) => {
    if (needsMigration(e)) return null;
    throw e;
  });
  const day = await dayFormatter();
  if (!rooms) return <EmptyState icon={<Users />} title="Peer interviews aren't available yet">{MIGRATION_MESSAGE}</EmptyState>;
  return (
    <>
      <PeerSetup />
      {rooms.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Your rooms</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {rooms.map((r) => {
                const role = roleOf(r, person.id)!;
                const other = r.hostId === person.id ? r.guestName : r.hostName;
                const over = r.session !== null && r.session.status !== "live";
                return (
                  <li key={r.code}>
                    <Link
                      href={`/peer/${r.code}`}
                      prefetch={false}
                      className="-mx-2 flex items-center gap-3 rounded-md px-2 py-3 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">
                          {roundLabel(r.roundType)}{other ? ` with ${other}` : ""}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          You {over ? "were" : "are"} the {role},{" "}
                          {day(r.createdAt)}
                        </span>
                      </span>
                      <Badge variant={over ? (r.scorecard ? "good" : "secondary") : "outline"}>
                        {over ? (r.scorecard ? "Scorecard shared" : "No scorecard yet") : r.session ? "Under way" : "Not started"}
                      </Badge>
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

export default function PeerPage() {
  return (
    <Page className="max-w-4xl">
      <PageHeader title="Peer interview" description="Practise with a friend on a video call. One asks, one answers, and the AI writes the notes and scores the answers." />
      <Suspense fallback={<Skeleton className="h-80" />}>
        <Peer />
      </Suspense>
    </Page>
  );
}
