import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ProgressBar, ScoreRing } from "@/components/ui/progress";
import { aRound, interviewHref } from "@/lib/dashboard/labels";
import type { CompanyReadiness, RoundReadiness } from "@/lib/study/readiness";

const nextHref = (r: CompanyReadiness) => interviewHref({ round: r.next.round, company: r.company, difficulty: r.next.difficulty });

function evidence(r: RoundReadiness, company: string): string {
  if (!r.interviews) return "Not tested yet, so it counts as 0";
  const n = `${r.interviews} recent ${r.interviews === 1 ? "interview" : "interviews"}`;
  if (company === "General") return n;
  return r.inMode ? `${n}, ${r.inMode} in ${company} mode` : `${n}, none in ${company} mode yet`;
}

/** One company in full: the score, each round behind it and what would raise it most. */
export function CompanyDetail({ readiness: r }: { readiness: CompanyReadiness }) {
  const general = r.company === "general";
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>{general ? "Ready for interviews" : `Ready for ${r.label}`}</CardTitle>
        <CardDescription>
          Your recent scores in the rounds {general ? "most companies use" : `${r.label} uses`}. The weights are our estimate of an entry-level loop.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col items-center gap-6 sm:flex-row sm:gap-8">
        <ScoreRing value={r.score} label={general ? "Interview readiness" : `${r.label} readiness`} size={168} />
        <div className="flex w-full min-w-0 flex-1 flex-col gap-5">
          <ul className="flex flex-col gap-4">
            {r.rounds.map((round) => (
              <li key={round.round} className="flex flex-col gap-1">
                <ProgressBar
                  value={round.value}
                  valueText={round.interviews ? `${round.value}` : "–"}
                  tone={round.interviews ? "score" : "neutral"}
                  label={
                    <>
                      {round.label} <span className="text-muted-foreground">({Math.round(round.weight * 100)}%)</span>
                    </>
                  }
                />
                <span className="text-xs text-muted-foreground">{evidence(round, r.label)}</span>
              </li>
            ))}
          </ul>
          <Link href={nextHref(r)} className={buttonVariants({ variant: "outline", className: "w-fit" })}>
            Do {aRound(r.next.round)} round <ArrowRight aria-hidden />
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

/** Every company side by side, for the dashboard. */
export function CompanyScores({ companies }: { companies: CompanyReadiness[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ready for each company</CardTitle>
        <CardDescription>
          Your recent scores, weighted by the rounds each company uses. A round you haven&apos;t been scored in counts as 0.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-4">
          {companies.map((c) => (
            <li key={c.company} className="flex items-center gap-4">
              <ScoreRing value={c.score} label={`${c.label} readiness`} size={72} />
              <div className="flex min-w-0 flex-col text-sm">
                <span className="font-semibold">{c.label}</span>
                <span className="text-muted-foreground">
                  {c.rounds.filter((r) => r.interviews).length} of {c.rounds.length} rounds scored
                </span>
                <Link href={nextHref(c)} className="py-1 font-medium text-link hover:underline">
                  Do {aRound(c.next.round)} round
                </Link>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
