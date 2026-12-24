"use client";

import { Drawing } from "@/components/report/BoardSection";
import { RunResults } from "@/components/coding/RunResults";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { languageLabel } from "@/lib/coding/types";
import type { BoardElement } from "@/lib/board/types";
import type { Code, FinishedRun, PeerWork } from "@/lib/peer/protocol";
import { cn } from "@/lib/utils";

/** The candidate's editor or whiteboard as the interviewer sees it: live, but not theirs to change. */
export function SharedWork({
  work,
  candidate,
  code,
  run,
  failing,
  drawing,
  className,
}: {
  work: PeerWork;
  candidate: string;
  code: Code | null;
  run: { id: number; result: FinishedRun } | null;
  /** What the failing tests check. */
  failing: string[];
  drawing: BoardElement[] | null;
  className?: string;
}) {
  return (
    <Card className={cn("flex animate-rise flex-col gap-0 overflow-hidden p-0", className)}>
      <section aria-label="Question" className="flex items-start justify-between gap-4 border-b p-5">
        <p className="max-w-[75ch] font-semibold text-pretty">{work.prompt}</p>
        <Badge variant="outline" className="shrink-0">{work.kind === "code" ? languageLabel(code?.language ?? "python") : "Whiteboard"}</Badge>
      </section>
      {work.kind === "code" ? (
        <>
          <div className="min-h-64 flex-1 overflow-auto" tabIndex={0} role="region" aria-label={`${candidate}'s code`}>
            <Code text={code?.code ?? work.starters[code?.language ?? "python"]} />
          </div>
          <section aria-label="Test results" aria-live="polite" className="flex max-h-[38%] flex-col gap-3 overflow-y-auto border-t p-4">
            {run ? <RunResults key={run.id} result={run.result} resultLabel="Their result" /> : <p className="text-sm text-muted-foreground">{candidate} hasn&apos;t run the code yet.</p>}
            {failing.length > 0 && (
              <p className="text-sm">
                <span className="font-semibold">Only you can see this. </span>The failing tests check: {failing.join("; ")}.
              </p>
            )}
          </section>
        </>
      ) : (
        <div className="min-h-64 flex-1 overflow-auto p-4">
          {drawing?.length ? <Drawing elements={drawing} label={`${candidate}'s drawing`} /> : <p className="text-sm text-muted-foreground">What {candidate} draws appears here.</p>}
        </div>
      )}
    </Card>
  );
}

function Code({ text }: { text: string }) {
  return (
    <pre className="min-w-max py-3 font-mono text-sm leading-[22px]">
      {text.split("\n").map((line, i) => (
        <div key={i} className="flex">
          <span aria-hidden className="w-12 shrink-0 pr-4 text-right text-muted-foreground select-none">{i + 1}</span>
          <code className="pr-4">{line || " "}</code>
        </div>
      ))}
    </pre>
  );
}
