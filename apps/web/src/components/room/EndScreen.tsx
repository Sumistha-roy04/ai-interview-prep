"use client";

import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { RecordingStatus } from "@/components/replay/RecordingStatus";
import { ReportLoader } from "@/components/report/ReportLoader";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatDuration } from "@/lib/interview/format";
import type { InterviewRecorder } from "@/lib/interview/recorder";
import type { Clip } from "@/lib/replay/call-recording";

/** Takes over the page when the interview ends, and shows the analysis. */
export function EndScreen({
  interviewer,
  elapsed,
  recorder,
  clip,
  signedIn,
  onRestart,
}: {
  interviewer: string;
  elapsed: number;
  /** Null after the scripted demo, which has no real answers to analyse. */
  recorder: InterviewRecorder | null;
  /** The recording being finished off, if the candidate asked for one. */
  clip: Promise<Clip | null> | null;
  signedIn: boolean;
  onRestart: () => void;
}) {
  return (
    <div className="flex animate-rise flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-2xl font-semibold tracking-tight">Your interview with {interviewer}</h2>
          <p className="text-muted-foreground">It lasted {formatDuration(elapsed)}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={onRestart}>
            <RotateCcw /> Interview again
          </Button>
          {signedIn ? (
            <Link href="/dashboard" className={buttonVariants({ variant: "outline" })}>
              Go to dashboard
            </Link>
          ) : (
            <Link href="/login" className={buttonVariants({ variant: "outline" })}>
              Sign in to keep your next one
            </Link>
          )}
        </div>
      </div>
      {recorder && clip && <RecordingStatus clip={clip} recorder={recorder} />}
      {recorder ? (
        <ReportLoader evaluate={() => recorder.evaluate()} canReopen={() => recorder.canReopen} />
      ) : (
        <Card>
          <CardContent className="flex flex-col gap-1">
            <p className="font-semibold">This was the scripted demo, so there are no answers to analyse</p>
            <p className="max-w-[65ch] text-sm text-muted-foreground">
              The live interviewer isn&apos;t available right now. Try again in a few minutes for a live interview with a full
              analysis.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
