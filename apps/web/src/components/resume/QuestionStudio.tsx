"use client";

import { useState } from "react";
import Link from "next/link";
import { LoaderCircle, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Segmented, Select } from "@/components/ui/form";
import { outOfTen } from "@/lib/report/types";
import { scoreTone } from "@/lib/score";
import { cn } from "@/lib/utils";
import { postJson } from "@/lib/resume/client";
import { DEFAULT_INTERVIEW_QUESTIONS, FOCUSES, MAX_INTERVIEW_QUESTIONS, type Focus, type QuestionView } from "@/lib/resume/types";

const LEVELS = ["Warm-up", "Easy", "Medium", "Hard", "Very hard"];

/** Questions not answered yet, projects first: that's where a resume interview goes deepest. */
const firstPick = (qs: QuestionView[]) =>
  qs
    .filter((q) => !q.result)
    .sort((a, b) => Number(b.kind === "project") - Number(a.kind === "project"))
    .slice(0, DEFAULT_INTERVIEW_QUESTIONS)
    .map((q) => q.id);

/** Write questions from the resume, choose some, and start an interview on them. */
export function QuestionStudio({
  resumeId,
  jobId,
  initial,
}: {
  resumeId: string;
  /** Set when the questions are for one job, on that job's page. */
  jobId?: string;
  initial: QuestionView[];
}) {
  const [questions, setQuestions] = useState(initial);
  const [picked, setPicked] = useState(() => firstPick(initial));
  const [focus, setFocus] = useState<Focus>("mixed");
  const [difficulty, setDifficulty] = useState(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setBusy(true);
    setError(null);
    const got = await postJson<{ questions: QuestionView[]; added: number }>(
      jobId ? `/api/jobs/${jobId}/questions` : `/api/resumes/${resumeId}/questions`,
      jobId ? { resumeId, difficulty } : { focus, difficulty },
    );
    if ("error" in got) setError(got.error);
    else {
      setQuestions(got.data.questions);
      setPicked(firstPick(got.data.questions.slice(0, got.data.added)));
    }
    setBusy(false);
  }

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const full = picked.length >= MAX_INTERVIEW_QUESTIONS;
  const href = `/interview/room?resume=${resumeId}&q=${picked.join(",")}&difficulty=${difficulty}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{jobId ? "Interview for this job" : "Interview on your resume"}</CardTitle>
        <CardDescription>
          {jobId ? "Questions on what the job needs, from your own work and from the gaps." : "Questions only you could be asked."} Pick up to {MAX_INTERVIEW_QUESTIONS}; three fit a 10-minute interview with follow-ups.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-4 rounded-lg bg-muted/60 p-4">
          {!jobId && <Segmented label="Ask about" name="focus" options={FOCUSES} value={focus} onChange={setFocus} disabled={busy} />}
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-40">
              <Field label="Difficulty">
                <Select value={difficulty} disabled={busy} onChange={(e) => setDifficulty(Number(e.target.value))}>
                  {LEVELS.map((l, i) => (
                    <option key={l} value={i + 1}>
                      {l}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Button variant={questions.length ? "outline" : "default"} className="h-11" onClick={generate} disabled={busy}>
              {busy ? <LoaderCircle aria-hidden className="animate-spin" /> : <Sparkles aria-hidden />}
              {busy ? "Writing questions…" : questions.length ? "Write more questions" : "Write my questions"}
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-sm font-medium text-bad">
              {error}
            </p>
          )}
        </div>

        {questions.length > 0 && (
          <>
            <ul className="flex flex-col gap-2">
              {questions.map((q) => (
                <QuestionRow key={q.id} q={q} checked={picked.includes(q.id)} locked={full && !picked.includes(q.id)} onToggle={() => toggle(q.id)} />
              ))}
            </ul>
            <div className="sticky bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3 shadow-elevate">
              <p className="text-sm" role="status">
                <span className="font-semibold">{picked.length}</span> of {MAX_INTERVIEW_QUESTIONS} picked
              </p>
              {picked.length ? (
                <Link href={href} className={buttonVariants()}>
                  Start interview
                </Link>
              ) : (
                <Button disabled>Start interview</Button>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function QuestionRow({ q, checked, locked, onToggle }: { q: QuestionView; checked: boolean; locked: boolean; onToggle: () => void }) {
  return (
    <li className={cn("rounded-lg border border-input transition-colors", checked && "border-ring bg-accent ring-1 ring-ring")}>
      <label className={cn("flex cursor-pointer gap-3 p-3.5", locked && "cursor-default opacity-60")}>
        <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={checked} disabled={locked} onChange={onToggle} />
        <span className="flex min-w-0 flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {q.topic} · {LEVELS[q.difficulty - 1]}
            {q.kind === "job" ? <Badge variant="warn">Gap</Badge> : q.concern && <Badge variant="warn">Tests a weak line</Badge>}
          </span>
          <span className="font-medium">{q.prompt}</span>
          <span className="text-sm text-muted-foreground">{q.kind === "job" ? "From the job" : "From your resume"}: “{q.claim}”</span>
        </span>
      </label>
      {q.result && <Result result={q.result} />}
    </li>
  );
}

function Points({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="font-semibold">{title}</p>
      <ul className="list-disc pl-4 text-muted-foreground">
        {items.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </div>
  );
}

function Result({ result }: { result: NonNullable<QuestionView["result"]> }) {
  const tone = scoreTone(result.score, 100);
  return (
    <details className="border-t px-3.5 py-2.5 text-sm">
      <summary className="cursor-pointer font-medium">
        Last answer: <Badge variant={tone}>{outOfTen(result.score)} out of 10</Badge>
      </summary>
      <div className="flex flex-col gap-2 pt-2.5">
        <Points title="Explain it better next time" items={result.suggestions} />
        <Points title="A strong answer covers" items={result.strongAnswer} />
        <Link href={`/interview/report/${result.sessionId}`} className="font-medium text-link underline-offset-4 hover:underline">
          Open the full report
        </Link>
      </div>
    </details>
  );
}
