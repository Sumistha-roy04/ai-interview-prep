"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { LoaderCircle } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { InterviewRecorder } from "@/lib/interview/recorder";
import type { Clip } from "@/lib/replay/call-recording";
import { saveRecording } from "@/lib/replay/client";

type State = { step: "saving" } | { step: "saved"; id: string } | { step: "failed"; clip: Clip | null };

/** Saves the recording once the interview has ended, and says how that went. */
export function RecordingStatus({ clip: pending, recorder }: { clip: Promise<Clip | null>; recorder: InterviewRecorder }) {
  const [state, setState] = useState<State>({ step: "saving" });

  const save = useCallback(async (): Promise<State> => {
    const [clip, id] = await Promise.all([pending, recorder.savedId()]);
    const saved = clip && id ? await saveRecording(id, clip, recorder.t0).catch(() => false) : false;
    return saved && id ? { step: "saved", id } : { step: "failed", clip };
  }, [pending, recorder]);

  useEffect(() => {
    void save().then(setState);
  }, [save]);

  // The video only exists in this tab until it's saved.
  const unsaved = state.step === "saving" || (state.step === "failed" && state.clip !== null);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-5 py-3.5 text-sm">
      {state.step === "saving" && (
        <p className="flex items-center gap-2.5">
          <LoaderCircle aria-hidden className="size-4 animate-spin text-link" />
          Saving your recording. Keep this page open.
        </p>
      )}
      {state.step === "saved" && (
        <>
          <p>Your recording is saved, and only you can watch it.</p>
          <Link href={`/interview/report/${state.id}/replay`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            Watch the replay
          </Link>
        </>
      )}
      {state.step === "failed" && (
        <>
          <p>{state.clip ? "Your recording couldn't be saved. Your answers are not affected." : "Nothing was recorded this time."}</p>
          {state.clip && (
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={() => {
                  setState({ step: "saving" });
                  void save().then(setState);
                }}
              >
                Try again
              </Button>
              <Button variant="outline" size="sm" onClick={() => download(state.clip!)}>
                Download it
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function download(clip: Clip) {
  const url = URL.createObjectURL(clip.blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: `interview.${clip.ext}` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
