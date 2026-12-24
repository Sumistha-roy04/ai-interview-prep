"use client";

import { useEffect, useRef } from "react";
import { languageLabel, type CodeSnapshot } from "@/lib/coding/types";
import { langOf } from "@/lib/speech/hindi";
import { cn } from "@/lib/utils";

export type TranscriptLine = {
  who: "ai" | "you";
  text: string;
  /** On an interviewer line: they interrupted. On yours: you were interrupted. */
  cutIn?: boolean;
  /** Something that happened in the editor, with the code as it was. */
  snapshot?: CodeSnapshot;
};

/** The conversation so far, newest at the bottom. `footer` stays pinned under it. */
export function TranscriptPanel({
  lines,
  interviewer,
  pending,
  empty,
  footer,
}: {
  lines: TranscriptLine[];
  interviewer: string;
  /** What the candidate is saying right now, before the turn ends. */
  pending?: string;
  empty: string;
  footer?: React.ReactNode;
}) {
  const list = useRef<HTMLOListElement>(null);
  const following = useRef(true);
  useEffect(() => {
    if (following.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [lines, pending]);

  return (
    <section aria-label="Transcript" className="flex min-h-0 flex-1 flex-col gap-3">
      <h2 className="text-lg font-semibold">Transcript</h2>
      {lines.length === 0 && !pending ? (
        <p className="flex-1 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ol
          ref={list}
          tabIndex={0}
          aria-label="Conversation"
          onScroll={(e) => {
            const el = e.currentTarget;
            following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
          }}
          className="flex max-h-80 min-h-0 flex-1 flex-col gap-4 overflow-y-auto rounded-md pr-1 text-sm leading-relaxed outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60 lg:max-h-none"
        >
          {lines.map((line, i) => (
            <li key={i} className="animate-rise">
              <Speaker name={line.who === "ai" ? interviewer : "You"} ai={line.who === "ai"} note={line.who === "ai" && line.cutIn ? "cut in" : undefined} />
              <span lang={langOf(line.text)}>{line.text}</span>
              {line.snapshot && (
                <details className="mt-1">
                  <summary className="w-fit text-link">{languageLabel(line.snapshot.language)} code at this point</summary>
                  <pre className="mt-1.5 max-h-56 overflow-auto rounded-md bg-muted p-3 font-mono text-xs leading-relaxed">{line.snapshot.code}</pre>
                </details>
              )}
              {line.who === "you" && line.cutIn && " …"}
            </li>
          ))}
          {pending && (
            <li className="text-muted-foreground">
              <Speaker name="You" ai={false} />
              <span lang={langOf(pending)}>{pending}</span>
            </li>
          )}
        </ol>
      )}
      {footer}
    </section>
  );
}

function Speaker({ name, ai, note }: { name: string; ai: boolean; note?: string }) {
  return (
    <span className="mb-0.5 flex items-center gap-2 text-foreground">
      <span aria-hidden className={cn("size-2 rounded-full", ai ? "bg-chart-2" : "bg-chart-1")} />
      <span className="font-semibold">{name}</span>
      {note && <span className="rounded-full bg-warn/10 px-2 text-xs font-medium text-warn">{note}</span>}
    </span>
  );
}
