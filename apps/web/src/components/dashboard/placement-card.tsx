import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/page";
import { daysBetween } from "@/lib/dashboard/dates";
import { loadOpenings } from "@/lib/dashboard/load-openings";
import { rankOpenings } from "@/lib/dashboard/openings";
import type { Drive } from "@/lib/dashboard/types";
import { AddDrive, DriveList, OpeningList } from "./drives";

async function LiveOpenings({ targets, tracked, canTrack }: { targets: string[]; tracked: string[]; canTrack: boolean }) {
  const { openings, checked } = await loadOpenings();
  const shown = rankOpenings(openings, targets);
  if (!checked.length) {
    return <p className="text-sm text-muted-foreground">Company job boards can&apos;t be reached right now. Try again later.</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      {shown.length ? (
        <OpeningList openings={shown} tracked={tracked} canTrack={canTrack} />
      ) : (
        <p className="text-sm text-muted-foreground">No intern or entry-level tech roles in India are listed right now.</p>
      )}
      <p className="text-xs text-muted-foreground">Read from the public job boards of {checked.join(", ")}.</p>
    </div>
  );
}

/** The student's own drives first, then real openings from company job boards. */
export function PlacementCard({ drives, targets, today }: { drives: Drive[] | null; targets: string[]; today: string }) {
  const isOpen = (d: Drive) => d.status !== "closed" && (d.date === null || daysBetween(today, d.date) >= 0);
  const upcoming = drives?.filter(isOpen) ?? [];
  const past = drives?.filter((d) => !isOpen(d)) ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Upcoming opportunities</CardTitle>
        <CardDescription>Campus drives and applications you&apos;re tracking, then live openings.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {drives === null ? (
          <p className="text-sm text-muted-foreground">
            Tracking needs the latest database update. Run <code>npm run db:migrate</code> in <code>apps/web</code>, then reload.
          </p>
        ) : (
          <>
            {upcoming.length ? (
              <DriveList drives={upcoming} today={today} />
            ) : (
              <p className="text-sm text-muted-foreground">
                Nothing coming up. Add a drive from your placement cell and its date will feed into your daily tasks.
              </p>
            )}
            <AddDrive />
            {past.length > 0 && (
              <details className="text-sm">
                <summary className="w-fit text-muted-foreground hover:text-foreground">Past and closed ({past.length})</summary>
                <div className="mt-3">
                  <DriveList drives={past} today={today} />
                </div>
              </details>
            )}
          </>
        )}
        <div className="flex flex-col gap-3 border-t pt-4">
          <h3 className="text-sm font-semibold">Live intern and entry-level openings in India</h3>
          <Suspense fallback={<Skeleton className="h-32" />}>
            <LiveOpenings targets={targets} tracked={drives?.flatMap((d) => (d.url ? [d.url] : [])) ?? []} canTrack={drives !== null} />
          </Suspense>
        </div>
      </CardContent>
    </Card>
  );
}
