"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ProgressBar, ScoreRing } from "@/components/ui/progress";
import { postJson } from "@/lib/resume/client";
import { CRITERIA, SECTION_LABEL, type ResumeReviewView, type ReviewedLine } from "@/lib/resume/review";

/** Runs the scoring, which takes one model call. */
export function ReviewButton({ resumeId }: { resumeId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run() {
    setBusy(true);
    setError(null);
    const got = await postJson(`/api/resumes/${resumeId}/review`);
    if ("error" in got) setError(got.error);
    else router.refresh();
    setBusy(false);
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <Button onClick={run} disabled={busy}>
        {busy && <LoaderCircle aria-hidden className="animate-spin" />}
        {busy ? "Reading every line…" : "Score my resume"}
      </Button>
      {error && (
        <p role="alert" className="text-sm font-medium text-bad">
          {error}
        </p>
      )}
    </div>
  );
}

/** Shows the blanks a rewrite leaves for the owner to fill in. */
export function WithBlanks({ text }: { text: string }) {
  return text.split(/(\[[^\[\]]{1,80}\])/).map((part, i) =>
    i % 2 ? (
      <mark key={i} className="rounded bg-primary/25 px-1 text-inherit">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

/** The score, what to change first, then every line with a better version of the weak ones to pick. */
export function ReviewView({ resumeId, review }: { resumeId: string; review: ResumeReviewView }) {
  const router = useRouter();
  const rewritten = review.lines.flatMap((l, i) => (l.rewrite ? [i] : []));
  const [picked, setPicked] = useState(rewritten);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function build() {
    setBusy(true);
    setError(null);
    const got = await postJson<{ id: string }>("/api/resume-drafts", { resumeId, lines: picked });
    if ("error" in got) {
      setError(got.error);
      setBusy(false);
    } else router.push(`/resume/builder/${got.data.id}`);
  }
  const toggle = (i: number) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));

  const groups = review.lines.reduce<{ key: string; section: string; about: string; lines: { line: ReviewedLine; index: number }[] }[]>((all, line, index) => {
    const key = `${line.section}:${line.about}`;
    const last = all.at(-1);
    if (last?.key === key) last.lines.push({ line, index });
    else all.push({ key, section: line.section, about: line.about, lines: [{ line, index }] });
    return all;
  }, []);

  return (
    <div className="flex flex-col gap-8">
      <Card>
        <CardContent className="grid items-center gap-x-10 gap-y-6 md:grid-cols-[auto_minmax(0,1fr)]">
          <ScoreRing value={review.overall} label="Resume score" size={176} className="justify-self-center" />
          <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {CRITERIA.map(({ key, label, about }) => {
              const value = review.criteria[key];
              return value === null ? null : (
                <div key={key} className="flex flex-col gap-1">
                  <ProgressBar label={label} value={value} tone="score" valueText={`${value} / 100`} />
                  <p className="text-sm text-muted-foreground">{about}.</p>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {review.fixes.length > 0 && (
          <section aria-labelledby="fixes" className="flex flex-col gap-3">
            <h2 id="fixes" className="font-display text-xl font-semibold">
              What would help most
            </h2>
            <ol className="flex max-w-[65ch] list-decimal flex-col gap-3 pl-5 marker:font-semibold marker:text-muted-foreground">
              {review.fixes.map((f) => (
                <li key={f.fix} className="pl-1">
                  <span className="font-semibold">{SECTION_LABEL[f.section] ?? "Whole resume"}:</span> {f.fix}
                </li>
              ))}
            </ol>
          </section>
        )}
        {review.sections.length > 1 && (
          <Card>
            <CardHeader>
              <CardTitle>By section</CardTitle>
              <CardDescription>How strong the lines are in each.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {review.sections.map((s) => (
                <ProgressBar key={s.section} label={SECTION_LABEL[s.section]} value={s.score} tone="score" valueText={`${s.score} / 100`} />
              ))}
            </CardContent>
          </Card>
        )}
      </div>

      <section aria-labelledby="lines" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="lines" className="font-display text-xl font-semibold">
            Line by line
          </h2>
          <p className="max-w-[65ch] text-sm text-muted-foreground">
            {rewritten.length
              ? "Tick the rewrites you want and they go into the builder. Fill in the highlighted blanks with your real numbers, and only keep what's true."
              : "None of your lines needed rewriting."}
          </p>
        </div>
        <div className="flex flex-col gap-6">
          {groups.map((g) => (
            <Card key={g.key}>
              <CardHeader>
                <CardTitle>{g.about}</CardTitle>
                {g.section !== "achievements" && <CardDescription>{SECTION_LABEL[g.section]}</CardDescription>}
              </CardHeader>
              <CardContent>
                <ul className="divide-y">
                  {g.lines.map(({ line, index }) => (
                    <li key={index} className="flex flex-col gap-2.5 py-4 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-4">
                        <p className="max-w-[75ch]">{line.text}</p>
                        <ImpactBadge impact={line.impact} />
                      </div>
                      {line.why && <p className="text-sm text-muted-foreground">{line.why}</p>}
                      {line.rewrite && (
                        <label className="flex max-w-[75ch] cursor-pointer items-start gap-3 rounded-lg bg-good/10 p-3.5">
                          <input type="checkbox" checked={picked.includes(index)} onChange={() => toggle(index)} className="mt-1 size-4 shrink-0 accent-primary" />
                          <span>
                            <span className="sr-only">Use this version: </span>
                            <WithBlanks text={line.rewrite} />
                          </span>
                        </label>
                      )}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <div className="sticky bottom-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card p-4 shadow-elevate">
        <Button onClick={build} disabled={busy}>
          {busy ? <LoaderCircle aria-hidden className="animate-spin" /> : null}
          Open in the builder <ArrowRight aria-hidden />
        </Button>
        <p className="text-sm text-muted-foreground" role={error ? "alert" : undefined}>
          {error ?? (picked.length ? `With ${picked.length === 1 ? "1 rewrite" : `${picked.length} rewrites`}. Your uploaded file isn't changed.` : "With your lines as they are.")}
        </p>
      </div>
    </div>
  );
}

function ImpactBadge({ impact }: { impact: number | null }) {
  if (impact === null) return null;
  return (
    <Badge variant={impact >= 4 ? "good" : impact === 3 ? "warn" : "bad"} className="shrink-0">
      {impact >= 4 ? "Strong" : impact === 3 ? "Decent" : "Weak"}
    </Badge>
  );
}
