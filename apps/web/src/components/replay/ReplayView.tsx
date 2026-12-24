"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/page";
import { formatDuration } from "@/lib/interview/format";
import { fetchRecording } from "@/lib/replay/client";
import { currentAt, type ReplayAnswer, type ReplayTurn } from "@/lib/replay/types";
import { outOfTen, topicLabel } from "@/lib/report/types";
import { scoreTone, scoreWord } from "@/lib/score";
import { cn } from "@/lib/utils";

type Props = {
  turns: ReplayTurn[];
  answers: ReplayAnswer[];
  interviewer: string;
  recording: { path: string; offsetMs: number } | null;
  /** The first transcript turn of the answer to open on, from a link in the report. */
  openAt: number | null;
};

const FILL = { good: "bg-good", warn: "bg-warn", bad: "bg-bad" } as const;

/** The interview again: video, a strip of scored answers, and the transcript, all moving together. */
export function ReplayView({ turns, answers, interviewer, recording, openAt }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const opening = answers.find((a) => a.seqs[0] === openAt) ?? null;
  const [ms, setMs] = useState(opening?.startMs ?? 0);
  const [picked, setPicked] = useState<ReplayAnswer | null>(opening); // only used until the video moves past it
  const offset = recording?.offsetMs ?? 0;

  const seek = useCallback(
    (to: number, play = true) => {
      setMs(to);
      const v = video.current;
      if (!v) return;
      v.currentTime = Math.max(0, (to - offset) / 1000);
      if (play) void v.play().catch(() => {});
    },
    [offset],
  );

  const turn = currentAt(turns, ms);
  const playing = currentAt(answers, ms);
  const weakest = answers.length ? answers.reduce((low, a) => (a.overall < low.overall ? a : low)) : null;
  const answer = picked ?? playing ?? weakest;
  const pick = (a: ReplayAnswer) => {
    setPicked(a);
    seek(a.startMs);
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="flex min-w-0 flex-col gap-5">
        {recording && (
          <Recording
            path={recording.path}
            videoRef={video}
            startAt={Math.max(0, (ms - offset) / 1000)}
            onTime={(s) => {
              const now = s * 1000 + offset;
              setMs(now);
              setPicked((p) => (p && (now < p.startMs - 1500 || now > p.endMs + 1500) ? null : p));
            }}
          />
        )}
        {answers.length > 0 && <AnswerStrip answers={answers} current={answer} onPick={pick} />}
        {answer && <AnswerPanel key={answer.seqs[0]} answer={answer} number={answers.indexOf(answer) + 1} />}
      </div>
      <Transcript turns={turns} answers={answers} current={turn} interviewer={interviewer} onSeek={(t) => { setPicked(null); seek(t.startMs); }} />
    </div>
  );
}

function Recording({
  path,
  videoRef,
  startAt,
  onTime,
}: {
  path: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  startAt: number;
  onTime: (seconds: number) => void;
}) {
  const [src, setSrc] = useState<string | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const ready = useRef(false); // false while the browser is still working out how long the file is

  useEffect(() => {
    let url: string | null = null;
    let gone = false;
    void fetchRecording(path)
      .catch(() => null)
      .then((blob) => {
        if (gone) return;
        url = blob && URL.createObjectURL(blob);
        setSrc(url ?? "failed");
      });
    return () => {
      gone = true;
      ready.current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, attempt]);

  if (src === "failed") {
    return (
      <Card role="alert">
        <CardContent className="flex flex-col items-start gap-3 text-sm">
          <p>The recording couldn&apos;t be loaded. The transcript and your answers are still here.</p>
          <Button
            size="sm"
            onClick={() => {
              setSrc(null);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (!src) {
    return (
      <div role="status">
        <Skeleton className="aspect-[4/3] max-h-[60vh] w-full rounded-xl" />
        <span className="sr-only">Loading your recording</span>
      </div>
    );
  }

  const begin = (v: HTMLVideoElement) => {
    ready.current = true;
    v.currentTime = startAt;
  };
  return (
    <video
      ref={videoRef}
      src={src}
      controls
      playsInline
      aria-label="Your recorded interview"
      className="aspect-[4/3] max-h-[60vh] w-full rounded-xl bg-black object-contain"
      onLoadedMetadata={(e) => {
        const v = e.currentTarget;
        // Files made by a browser don't say how long they are. Jumping far past the end makes the player find out.
        if (Number.isFinite(v.duration)) begin(v);
        else v.currentTime = 1e7;
      }}
      onDurationChange={(e) => {
        if (!ready.current && Number.isFinite(e.currentTarget.duration)) begin(e.currentTarget);
      }}
      onTimeUpdate={(e) => {
        if (ready.current) onTime(e.currentTarget.currentTime);
      }}
    />
  );
}

/** One block per answer, as wide as it was long, coloured by its score. */
function AnswerStrip({ answers, current, onPick }: { answers: ReplayAnswer[]; current: ReplayAnswer | null; onPick: (a: ReplayAnswer) => void }) {
  return (
    <div role="group" aria-label="Your scored answers" className="flex gap-1.5">
      {answers.map((a, i) => {
        const tone = scoreTone(a.overall);
        return (
          <button
            key={a.seqs[0]}
            type="button"
            aria-pressed={a === current}
            aria-label={`Answer ${i + 1}, ${outOfTen(a.overall)} out of 10, ${scoreWord(a.overall)}, at ${formatDuration(a.startMs)}`}
            onClick={() => onPick(a)}
            style={{ flexGrow: Math.max(1, a.endMs - a.startMs) }}
            className={cn(
              "flex min-w-14 basis-0 flex-col gap-1.5 rounded-md border border-transparent p-2 text-left text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60",
              a === current && "border-ring bg-accent",
            )}
          >
            <span aria-hidden className={cn("h-1.5 w-full rounded-full", FILL[tone])} />
            <span className="font-semibold tabular-nums">{outOfTen(a.overall)}</span>
          </button>
        );
      })}
    </div>
  );
}

function AnswerPanel({ answer: a, number }: { answer: ReplayAnswer; number: number }) {
  return (
    <Card className="animate-fade">
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-sm text-muted-foreground">
              Answer {number}
              {a.topic && ` · ${topicLabel(a.topic)}`}
            </p>
            <h2 className="font-semibold text-pretty">{a.question || "Opening"}</h2>
          </div>
          <Badge variant={scoreTone(a.overall)} className="shrink-0 text-sm tabular-nums">
            {outOfTen(a.overall)} / 10
          </Badge>
        </div>
        {a.verdict && <p>{a.verdict}</p>}
        <div className="grid gap-4 md:grid-cols-2">
          <Said title="What you said" text={a.answer} className="bg-muted" />
          <Said title="A stronger answer" text={a.betterAnswer} className="bg-good/10" />
        </div>
        {a.missing.length > 0 && (
          <div className="text-sm">
            <h3 className="font-semibold">What was missing</h3>
            <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-5 marker:text-muted-foreground">
              {a.missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Said({ title, text, className }: { title: string; text: string; className: string }) {
  if (!text) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      <p tabIndex={0} className={cn("max-h-72 overflow-auto rounded-lg p-4 text-sm leading-relaxed outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60", className)}>
        {text}
      </p>
    </div>
  );
}

function Transcript({
  turns,
  answers,
  current,
  interviewer,
  onSeek,
}: {
  turns: ReplayTurn[];
  answers: ReplayAnswer[];
  current: ReplayTurn | null;
  interviewer: string;
  onSeek: (t: ReplayTurn) => void;
}) {
  const list = useRef<HTMLOListElement>(null);
  const seq = current?.seq;
  // Keep the current line in view by scrolling the list only, never the page.
  useEffect(() => {
    const el = list.current;
    const line = el?.querySelector<HTMLElement>("[aria-current]");
    if (el && line) el.scrollTo({ top: line.offsetTop - el.clientHeight / 3, behavior: "smooth" });
  }, [seq]);

  return (
    <Card className="lg:sticky lg:top-6">
      <CardContent className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold">Transcript</h2>
        <ol ref={list} className="relative flex max-h-[70vh] flex-col gap-1 overflow-y-auto">
          {turns.map((t) => {
            const weak = t.speaker === "user" && answers.some((a) => a.isWeak && t.startMs >= a.startMs && t.endMs <= a.endMs);
            return (
              <li key={t.seq}>
                <button
                  type="button"
                  aria-current={t.seq === seq ? "time" : undefined}
                  onClick={() => onSeek(t)}
                  className={cn(
                    "flex w-full flex-col gap-1 rounded-md px-3 py-2.5 text-left text-sm leading-relaxed outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:ring-inset",
                    weak && "bg-bad/10",
                    t.seq === seq && "bg-accent ring-1 ring-ring ring-inset",
                  )}
                >
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <span className="font-semibold text-foreground">{t.speaker === "ai" ? interviewer : "You"}</span>
                    <span className="tabular-nums">{formatDuration(t.startMs)}</span>
                    {weak && <span className="font-medium text-bad">Weak answer</span>}
                  </span>
                  {t.text}
                </button>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
