"use client";

import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { GuideQuestion } from "@/lib/peer/protocol";
import { topicLabel } from "@/lib/report/types";
import { cn } from "@/lib/utils";

/** The interviewer's question list. Asking one tells the transcript which question the answer belongs to. */
export function Guide({
  questions,
  rubric,
  current,
  asked,
  live,
  onAsk,
}: {
  questions: GuideQuestion[];
  rubric: string[];
  current: string | null;
  asked: ReadonlySet<string>;
  /** The interview has started and isn't over. */
  live: boolean;
  onAsk: (id: string | null) => void;
}) {
  const [opened, setOpened] = useState<string | null>(null);
  const open = opened ?? current;
  return (
    <div className="flex flex-col gap-4 text-sm">
      <details className="group rounded-lg bg-muted px-3 py-2.5">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold [&::-webkit-details-marker]:hidden">
          What a strong answer shows
          <ChevronDown aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 marker:text-muted-foreground">
          {rubric.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </details>
      <p className="text-muted-foreground">
        {live
          ? "Press Ask when you ask a question, so its answer is scored with it. Small talk before the first one isn't scored."
          : "Read through these while you wait. You choose what to ask."}
      </p>
      <ol className="flex flex-col divide-y rounded-lg border">
        {questions.map((q) => {
          const isOpen = open === q.id;
          const isCurrent = current === q.id;
          return (
            <li key={q.id} className={cn("flex flex-col gap-3 p-3", isCurrent && "bg-accent")}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpened(isOpen ? "" : q.id)}
                className="flex flex-col items-start gap-1 rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60"
              >
                <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {topicLabel(q.topic)}, level {q.difficulty}
                  {isCurrent ? <Badge>Asking now</Badge> : asked.has(q.id) && <Badge variant="secondary"><Check aria-hidden /> Asked</Badge>}
                </span>
                <span className={cn("font-medium text-pretty", !isOpen && "line-clamp-2")}>{q.prompt}</span>
              </button>
              {isOpen && (
                <div className="flex flex-col gap-3">
                  {q.follow_ups.length > 0 && <Tips title="Follow-ups" items={q.follow_ups} />}
                  {q.notes.map((n) => (
                    <Tips key={n.label} title={n.label} items={n.items} ordered={n.label.startsWith("Hints")} />
                  ))}
                </div>
              )}
              {live && !isCurrent && isOpen && (
                <Button size="sm" className="self-start" onClick={() => { setOpened(null); onAsk(q.id); }}>
                  Ask this
                </Button>
              )}
            </li>
          );
        })}
      </ol>
      {live && current && (
        <Button variant="outline" size="sm" className="self-start" onClick={() => onAsk(null)}>
          Move on to their questions for you
        </Button>
      )}
    </div>
  );
}

function Tips({ title, items, ordered }: { title: string; items: string[]; ordered?: boolean }) {
  const List = ordered ? "ol" : "ul";
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs font-semibold text-muted-foreground">{title}</p>
      {items.length === 1 ? (
        <p>{items[0]}</p>
      ) : (
        <List className={cn("flex flex-col gap-1 pl-5 marker:text-muted-foreground", ordered ? "list-decimal" : "list-disc")}>
          {items.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </List>
      )}
    </div>
  );
}
