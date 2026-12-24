import { Check, CircleDashed, X } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScoreRing } from "@/components/ui/progress";
import { mustHaveLine, type JobMatch, type Requirement } from "@/lib/jobs/types";
import { cn } from "@/lib/utils";

const STATUS = {
  missing: { label: "Not on your resume", icon: X, tone: "text-bad" },
  partial: { label: "Only partly shown", icon: CircleDashed, tone: "text-warn" },
  shown: { label: "Shown", icon: Check, tone: "text-good" },
} as const;

/** The fit score, then each requirement, gaps first: that's the part to act on. */
export function MatchView({ match }: { match: JobMatch }) {
  const groups = (["missing", "partial", "shown"] as const)
    .map((status) => ({ status, items: match.requirements.filter((r) => r.status === status) }))
    .filter((g) => g.items.length > 0);
  return (
    <>
      <Card>
        <CardContent className="grid items-center gap-x-8 gap-y-5 sm:grid-cols-[auto_minmax(0,1fr)]">
          <ScoreRing value={match.fit} label="Fit score" size={150} className="justify-self-center" />
          <div className="flex flex-col gap-3">
            <p className="font-display text-xl font-semibold text-balance">{mustHaveLine(match.requirements)}</p>
            {match.missing.length > 0 && (
              <p>
                <span className="font-semibold">Missing: </span>
                {match.missing.join(", ")}
              </p>
            )}
            <p className="max-w-[60ch] text-sm text-muted-foreground">
              Must-haves count three times as much as nice-to-haves, and a partial match counts half. It compares words on
              paper, so it isn&apos;t your chance of getting the job.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>What the job asks for</CardTitle>
          <CardDescription>Only add something to your resume if you&apos;ve really done it.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          {groups.map(({ status, items }) => (
            <section key={status} className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold text-muted-foreground">
                {STATUS[status].label} ({items.length})
              </h3>
              <ul className="divide-y">
                {items.map((r) => (
                  <Row key={r.name} r={r} />
                ))}
              </ul>
            </section>
          ))}
        </CardContent>
      </Card>
    </>
  );
}

function Row({ r }: { r: Requirement }) {
  const { icon: Icon, tone } = STATUS[r.status];
  return (
    <li className="flex gap-3 py-3">
      <Icon aria-hidden className={cn("mt-1 size-4 shrink-0", tone)} />
      <div className="flex min-w-0 flex-col gap-1 text-sm">
        <p className="text-base font-semibold">
          {r.name}
          {r.importance === "nice" && <span className="ml-2 text-sm font-normal text-muted-foreground">nice to have</span>}
        </p>
        <p className="text-muted-foreground">Job: “{r.quote}”</p>
        {r.evidence && <p className="text-muted-foreground">You: “{r.evidence}”</p>}
        {r.advice && <p className="max-w-[65ch]">{r.advice}</p>}
      </div>
    </li>
  );
}
