import Link from "next/link";
import { ArrowRight, Lightbulb } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendChart } from "@/components/ui/charts";
import { ProgressBar } from "@/components/ui/progress";
import { formatDay, relativeDay } from "@/lib/dashboard/dates";
import { companyLabel, interviewHref, roundLabel } from "@/lib/dashboard/labels";
import { WEAK_BELOW, type Skill, type TechnicalSkills, type Weakness, type Week } from "@/lib/dashboard/metrics";
import { reportHref, type Recommendation } from "@/lib/dashboard/plan";
import type { InterviewRecord } from "@/lib/dashboard/types";
import { scoreTone, scoreWord } from "@/lib/score";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const Quiet = ({ children }: { children: React.ReactNode }) => <p className="max-w-[55ch] text-sm text-muted-foreground">{children}</p>;

export function WeeklyCard({ weeks }: { weeks: Week[] }) {
  const done = weeks.reduce((n, w) => n + w.interviews, 0);
  const hasScores = weeks.some((w) => w.score !== null);
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Weekly performance</CardTitle>
        <CardDescription>
          Average interview score per week. You did {count(done, "interview")} in the last {weeks.length} weeks.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {hasScores ? (
          <TrendChart
            title="Average interview score per week"
            data={weeks.map((w) => ({ label: formatDay(w.start), score: w.score }))}
            series={[{ key: "score", name: "Average score" }]}
          />
        ) : (
          <Quiet>None of them has a score yet, so there is nothing to plot.</Quiet>
        )}
      </CardContent>
    </Card>
  );
}

function SkillRow({ skill, unit }: { skill: Skill; unit: string }) {
  return (
    <li className="flex flex-col gap-1">
      <ProgressBar value={skill.score} valueText={`${skill.score}`} label={skill.label} tone="score" />
      <span className="text-xs text-muted-foreground">
        {count(skill.samples, unit)}
        {skill.change !== null && skill.change !== 0 && `, ${skill.change > 0 ? "up" : "down"} ${Math.abs(skill.change)} lately`}
      </span>
    </li>
  );
}

const Overall = ({ value }: { value: number | null }) =>
  value === null ? null : (
    <CardAction>
      <Badge variant={scoreTone(value)}>
        {value}, {scoreWord(value).toLowerCase()}
      </Badge>
    </CardAction>
  );

const TOPICS_SHOWN = 6;

export function TechnicalCard({ skills }: { skills: TechnicalSkills }) {
  const topics = skills.topics.slice(0, TOPICS_SHOWN);
  const rest = skills.topics.slice(TOPICS_SHOWN);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Technical skills</CardTitle>
        <CardDescription>From your technical, coding and system design rounds.</CardDescription>
        <Overall value={skills.overall} />
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {skills.rounds.length === 0 ? (
          <>
            <Quiet>No technical round has been scored yet. Do one to see your score for each topic.</Quiet>
            <Link
              href={interviewHref({ round: "technical" })}
              className="flex w-fit items-center gap-1.5 text-sm font-medium text-link hover:underline"
            >
              Start a technical round <ArrowRight aria-hidden className="size-4" />
            </Link>
          </>
        ) : topics.length === 0 ? (
          <ul className="flex flex-col gap-4">
            {skills.rounds.map((s) => (
              <SkillRow key={s.id} skill={s} unit="interview" />
            ))}
          </ul>
        ) : (
          <>
            <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              {topics.map((s) => (
                <SkillRow key={s.id} skill={s} unit="answer" />
              ))}
            </ul>
            {rest.length > 0 && (
              <details className="text-sm">
                <summary className="w-fit text-muted-foreground hover:text-foreground">Show {count(rest.length, "more topic")}</summary>
                <ul className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2">
                  {rest.map((s) => (
                    <SkillRow key={s.id} skill={s} unit="answer" />
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

type Speech = { pace: number | null; fillers: number | null };

export function CommunicationCard({ skills, overall, speech }: { skills: Skill[]; overall: number | null; speech: Speech }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Communication skills</CardTitle>
        <CardDescription>How your answers come across, from every round.</CardDescription>
        <Overall value={overall} />
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {skills.length ? (
          <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            {skills.map((s) => (
              <SkillRow key={s.id} skill={s} unit={s.id === "confidence" ? "interview" : "answer"} />
            ))}
          </ul>
        ) : (
          <Quiet>These fill in once your answers have been scored.</Quiet>
        )}
        {(speech.pace !== null || speech.fillers !== null) && (
          <dl className="flex flex-wrap gap-x-8 gap-y-3 border-t pt-4 text-sm">
            {speech.pace !== null && (
              <div>
                <dt className="text-muted-foreground">Speaking pace</dt>
                <dd className="font-semibold">{speech.pace} words a minute</dd>
              </div>
            )}
            {speech.fillers !== null && (
              <div>
                <dt className="text-muted-foreground">Filler words</dt>
                <dd className="font-semibold">{speech.fillers} per interview</dd>
              </div>
            )}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

export function WeaknessCard({ weaknesses, answers }: { weaknesses: Weakness[]; answers: number }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Weak spots</CardTitle>
        <CardDescription>Topics and answer qualities averaging under {WEAK_BELOW}, lowest first.</CardDescription>
      </CardHeader>
      <CardContent>
        {weaknesses.length ? (
          <ul className="flex flex-col divide-y">
            {weaknesses.map((w) => (
              <li key={`${w.kind}:${w.id}`} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
                <span className="w-8 shrink-0 text-xl font-semibold tabular-nums">{w.score}</span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium">{w.label}</span>
                  <span className="text-xs text-muted-foreground">
                    {w.round ? `${roundLabel(w.round)} topic` : "Answer quality"}, {count(w.samples, "answer")}
                  </span>
                </div>
                {w.round ? (
                  <Link
                    href={interviewHref({ round: w.round, topic: w.id })}
                    aria-label={`Practise ${w.label}`}
                    className="rounded-md px-2 py-2 text-sm font-medium text-link outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60"
                  >
                    Practise
                  </Link>
                ) : (
                  <Badge variant={scoreTone(w.score)}>{scoreWord(w.score)}</Badge>
                )}
              </li>
            ))}
          </ul>
        ) : answers > 0 ? (
          <Quiet>
            Nothing is averaging under {WEAK_BELOW} across your {count(answers, "scored answer")}.
          </Quiet>
        ) : (
          <Quiet>Weak spots show up once your answers have been scored.</Quiet>
        )}
      </CardContent>
    </Card>
  );
}

export function RecommendationsCard({ items }: { items: Recommendation[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recommended for you</CardTitle>
        <CardDescription>Picked from the AI feedback on your own answers.</CardDescription>
      </CardHeader>
      <CardContent>
        {items.length ? (
          <ul className="flex flex-col divide-y">
            {items.map((r) => (
              <li key={r.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <Lightbulb aria-hidden className="mt-0.5 size-5 shrink-0 text-link" />
                <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
                  <p>{r.text}</p>
                  <p className="flex flex-wrap items-baseline gap-x-3 text-xs text-muted-foreground">
                    {r.source}
                    <Link href={r.href} className="py-1 text-sm font-medium text-link hover:underline">
                      {r.action}
                    </Link>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Quiet>Recommendations come from your feedback, so they start after your first scored interview.</Quiet>
        )}
      </CardContent>
    </Card>
  );
}

const RECENT = 5;

export function RecentCard({ interviews, today }: { interviews: InterviewRecord[]; today: string }) {
  const recent = interviews.filter((i) => i.answersGiven > 0).slice(0, RECENT);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent mock interviews</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y">
          {recent.map((i) => {
            const body = (
              <>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium">
                    {roundLabel(i.round)} at {companyLabel(i.company)}
                  </span>
                  <span className="text-xs text-muted-foreground first-letter:uppercase">
                    {relativeDay(i.day, today)}
                    {i.minutes !== null && `, ${i.minutes} min`}, {count(i.answersGiven, "answer")}
                  </span>
                </div>
                {i.report ? (
                  <Badge variant={scoreTone(i.report.overall)}>
                    {i.report.overall}, {scoreWord(i.report.overall).toLowerCase()}
                  </Badge>
                ) : (
                  <Badge variant="outline">{i.awaitingScore ? "Get your score" : "Not scored"}</Badge>
                )}
              </>
            );
            return (
              <li key={i.id} className="py-1 first:pt-0 last:pb-0">
                {i.report || i.awaitingScore ? (
                  <Link
                    href={reportHref(i.id)}
                    className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/60"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 py-2.5">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
