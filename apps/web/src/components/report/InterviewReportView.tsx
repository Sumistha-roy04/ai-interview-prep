import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProgressBar, ScoreRing, Stat } from "@/components/ui/progress";
import { CRITERIA, outOfTen, topicLabel, type AnswerEvaluation, type InterviewReport } from "@/lib/report/types";
import { scoreTone, scoreWord } from "@/lib/score";
import { pauseNote, seconds, tone, waitNote } from "@/lib/voice/delivery";
import { langOf } from "@/lib/speech/hindi";
import { cn } from "@/lib/utils";
import { BoardSection } from "./BoardSection";
import { BodySection } from "./BodySection";
import { CodeSection } from "./CodeSection";
import { Points } from "./Points";

/** The finished analysis: verdict and the first thing to fix, then every answer, then delivery. */
export function InterviewReportView({ report, replayHref }: { report: InterviewReport; /** Set for a saved interview. */ replayHref?: string }) {
  const parts = [
    { label: "Accuracy", value: report.accuracy },
    { label: "Confidence", value: report.confidence },
    { label: "Communication", value: report.communication },
    { label: "Relevance", value: report.relevance },
  ];
  const [first, ...rest] = report.improvements;
  const weakest = report.answers.reduce((low, a) => (a.overall < low.overall ? a : low), report.answers[0]);

  return (
    <div className="flex flex-col gap-8">
      <Card>
        <CardContent className="grid items-center gap-x-10 gap-y-6 md:grid-cols-[auto_minmax(0,1fr)]">
          <ScoreRing value={report.overall} label="Overall score" size={176} className="justify-self-center" />
          <div className="flex min-w-0 flex-col gap-5">
            <p className="max-w-[70ch] text-pretty">{report.summary}</p>
            <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              {parts.map((p) => (
                <Criterion key={p.label} label={p.label} value={p.value} max={100} />
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {first && (
        <section aria-labelledby="fix-first" className="flex flex-col gap-2 border-l-4 border-primary pl-5">
          <h2 id="fix-first" className="text-sm font-semibold text-muted-foreground">
            Fix this first
          </h2>
          <p className="max-w-[60ch] font-display text-xl font-semibold text-balance">{first}</p>
        </section>
      )}

      {(report.strengths.length > 0 || rest.length > 0) && (
        <div className="grid gap-8 md:grid-cols-2">
          <Points title="What went well" items={report.strengths} className="text-base" />
          <Points title="Also work on" items={rest} className="text-base" />
        </div>
      )}

      {report.code && <CodeSection code={report.code} />}
      {report.board && <BoardSection board={report.board} />}

      <section aria-labelledby="answers" className="flex flex-col gap-3">
        <h2 id="answers" className="font-display text-xl font-semibold">
          Your answers
        </h2>
        {report.unscoredAnswers > 0 && (
          <p className="text-sm text-muted-foreground">
            {report.unscoredAnswers === 1 ? "1 answer wasn't" : `${report.unscoredAnswers} answers weren't`} scored, so the
            overall score doesn&apos;t include {report.unscoredAnswers === 1 ? "it" : "them"}.
          </p>
        )}
        <ol className="flex flex-col divide-y rounded-xl border bg-card">
          {report.answers.map((a, i) => (
            <li key={a.seqs[0]}>
              <Answer answer={a} number={i + 1} open={a === weakest} replayHref={replayHref} />
            </li>
          ))}
        </ol>
      </section>

      <SpeakingStats report={report} />
      {report.body && <BodySection body={report.body} />}
    </div>
  );
}

function Criterion({ label, value, max }: { label: string; value: number | null; max: 10 | 100 }) {
  if (value === null) {
    return (
      <div className="flex items-baseline justify-between gap-3 text-sm text-muted-foreground">
        <span>{label}</span>
        <span>{max === 10 ? "Doesn't apply" : "Not scored"}</span>
      </div>
    );
  }
  return (
    <ProgressBar
      label={label}
      value={value}
      tone="score"
      valueText={max === 10 ? `${outOfTen(value)} / 10` : `${value} / 100`}
    />
  );
}

function Answer({ answer: a, number, open, replayHref }: { answer: AnswerEvaluation; number: number; open: boolean; replayHref?: string }) {
  return (
    <details open={open} className="group">
      <summary className="flex cursor-pointer list-none items-start gap-4 px-5 py-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-sm text-muted-foreground">
            Answer {number}
            {a.topic && ` · ${topicLabel(a.topic)}`}
          </span>
          <span className="line-clamp-2 font-semibold group-open:line-clamp-none">{a.question || "Opening"}</span>
        </div>
        <Badge variant={scoreTone(a.overall)} className="mt-0.5 shrink-0 text-sm tabular-nums">
          {outOfTen(a.overall)} / 10<span className="sr-only">, {scoreWord(a.overall)}</span>
        </Badge>
        <ChevronDown aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>

      <div className="flex flex-col gap-6 px-5 pb-6">
        {a.verdict && <p className="max-w-[70ch]">{a.verdict}</p>}
        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="flex min-w-0 flex-col gap-5">
            <Points title="What was good" items={a.good} />
            <Points title="What was missing" items={a.missing} />
            <Points title="Mistakes and misconceptions" items={a.mistakes} />
            <Points title="How to improve" items={a.suggestions} />
          </div>
          <div className="flex flex-col gap-3">
            {CRITERIA.map((c) => (
              <Criterion key={c.key} label={c.label} value={a.scores[c.key]} max={10} />
            ))}
          </div>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Quote title="What you said" text={a.answer} />
          <Quote title="A stronger answer" text={a.betterAnswer} strong />
        </div>
        <Points title="Be ready for these follow-ups" items={a.followUps} />
        {replayHref && (
          <Link href={`${replayHref}?answer=${a.seqs[0]}`} className="w-fit text-sm font-medium text-link underline-offset-4 hover:underline">
            Go to this answer in the replay
          </Link>
        )}
      </div>
    </details>
  );
}

function Quote({ title, text, strong }: { title: string; text: string; strong?: boolean }) {
  if (!text) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      <p lang={langOf(text)} className={cn("max-w-[65ch] rounded-lg p-4 text-sm leading-relaxed", strong ? "bg-good/10" : "bg-muted")}>{text}</p>
    </div>
  );
}

function SpeakingStats({ report }: { report: InterviewReport }) {
  const { words, wpm, fillerCount, fillerWords } = report.delivery;
  const per100 = words ? Math.round((fillerCount / words) * 1000) / 10 : null;
  const voice = report.voice;
  const pitch = voice && tone(voice);
  const top = Object.entries(fillerWords)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  return (
    <Card>
      <CardHeader>
        <CardTitle>How you spoke</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-6 sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <Stat label="Speaking pace" value={wpm ?? "–"} unit={wpm ? "words a minute" : undefined} />
            <p className="text-sm text-muted-foreground">{paceNote(wpm)}</p>
          </div>
          <div className="flex flex-col gap-1">
            <Stat label="Filler words" value={fillerCount} />
            {per100 !== null && <p className="text-sm text-muted-foreground">{per100} in every 100 words</p>}
          </div>
          <Stat label="Words spoken or typed" value={words ?? "–"} />
          {voice && pitch && (
            <>
              <div className="flex flex-col gap-1">
                <Stat label="Pauses in your answers" value={voice.pauses} />
                <p className="text-sm text-muted-foreground">{pauseNote(voice)}</p>
              </div>
              <div className="flex flex-col gap-1">
                <Stat label="Time before you answer" value={voice.waitMs === null ? "–" : seconds(voice.waitMs)} />
                <p className="text-sm text-muted-foreground">{waitNote(voice)}</p>
              </div>
              <div className="flex flex-col gap-1">
                <Stat label="Tone of voice" value={pitch.label} />
                <p className="text-sm text-muted-foreground">{pitch.note}</p>
              </div>
            </>
          )}
        </div>
        {top.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Most used: {top.map(([word, n]) => `“${word}” ${n}×`).join(", ")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function paceNote(wpm: number | null): string {
  if (wpm === null) return "Not enough speech to measure";
  if (wpm < 110) return "On the slow side; 110 to 170 is comfortable";
  if (wpm > 170) return "On the fast side; 110 to 170 is comfortable";
  return "A comfortable pace";
}
