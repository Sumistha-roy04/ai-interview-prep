"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/page";
import { EvaluationError, readEvaluation } from "@/lib/interview/recorder";
import type { Evaluation } from "@/lib/report/types";
import { InterviewReportView } from "./InterviewReportView";

type State =
  | { step: "loading" }
  | { step: "done"; evaluation: Evaluation }
  | { step: "failed"; quota: boolean; retryAfterS: number | null };

/** Asks for the analysis as soon as it's on screen, and shows it, or says why it can't. */
export function ReportLoader({
  evaluate,
  canReopen = () => true,
}: {
  evaluate: () => Promise<Evaluation>;
  /** Whether the interview is saved, so the analysis can still be made later. */
  canReopen?: () => boolean;
}) {
  const [state, setState] = useState<State>({ step: "loading" });
  const evaluateRef = useRef(evaluate);
  const canReopenRef = useRef(canReopen);
  const [saved, setSaved] = useState(true);

  const run = useCallback(async () => {
    try {
      setState({ step: "done", evaluation: await evaluateRef.current() });
    } catch (e) {
      setSaved(canReopenRef.current());
      const known = e instanceof EvaluationError ? e : null;
      setState({ step: "failed", quota: known?.kind === "quota", retryAfterS: known?.retryAfterS ?? null });
    }
  }, []);

  useEffect(() => {
    void run();
  }, [run]);

  if (state.step === "loading") return <Loading />;
  if (state.step === "failed") {
    return (
      <Card role="alert">
        <CardContent className="flex flex-col items-start gap-3">
          <div className="flex flex-col gap-1">
            <p className="font-semibold">
              {state.quota ? "Today's free analysis limit is used up" : "The analysis didn't go through"}
            </p>
            <p className="max-w-[65ch] text-sm text-muted-foreground">
              {state.quota
                ? `The model allows a set number of requests a day. ${waitText(state.retryAfterS)}`
                : "Check that the voice service is running, then try again."}{" "}
              {saved
                ? "Your answers are saved, so you can also come back to it from your dashboard."
                : "This interview isn't saved to an account, so keep this page open until the analysis is done."}
            </p>
          </div>
          <Button
            onClick={() => {
              setState({ step: "loading" });
              void run();
            }}
          >
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (!state.evaluation.scored) return <NotScored />;
  return <InterviewReportView report={state.evaluation} />;
}

/** For a saved interview that ended without a report, such as when the daily limit had run out. */
export function SavedReportLoader({ sessionId }: { sessionId: string }) {
  return (
    <ReportLoader
      evaluate={async () => {
        const res = await fetch(`/api/interviews/${sessionId}/report`, { method: "POST" }).catch(() => {
          throw new EvaluationError("unavailable");
        });
        return readEvaluation(res);
      }}
    />
  );
}

export function waitText(seconds: number | null): string {
  if (seconds === null) return "Try again later.";
  const minutes = Math.ceil(seconds / 60);
  if (minutes <= 1) return "Try again in a minute.";
  if (minutes < 90) return `Try again in about ${minutes} minutes.`;
  return `Try again in about ${Math.round(minutes / 60)} hours.`;
}

function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <div role="status">
        <p className="font-semibold">Going through your answers…</p>
        <p className="text-sm text-muted-foreground">This usually takes a few seconds, and up to a minute when it&apos;s busy.</p>
      </div>
      <Skeleton className="h-56 rounded-xl" />
      <Skeleton className="h-28 rounded-xl" />
      <Skeleton className="h-28 rounded-xl" />
    </div>
  );
}

function NotScored() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1">
        <p className="font-semibold">There wasn&apos;t enough to score</p>
        <p className="max-w-[65ch] text-sm text-muted-foreground">
          The interview ended before you had answered a question in any detail. Answer at least one in full and you&apos;ll
          get scores and feedback here.
        </p>
      </CardContent>
    </Card>
  );
}
