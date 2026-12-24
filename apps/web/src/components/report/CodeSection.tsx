"use client";

import { useState } from "react";
import { Output } from "@/components/coding/RunResults";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { languageLabel } from "@/lib/coding/types";
import { formatDuration } from "@/lib/interview/format";
import type { CodeReport } from "@/lib/report/types";
import { scoreTone } from "@/lib/score";
import { cn } from "@/lib/utils";

/** The code from a live coding round: how it did, what's wrong with it, and how it got there run by run. */
export function CodeSection({ code: c }: { code: CodeReport }) {
  const [shown, setShown] = useState<number | null>(null); // an earlier run, or null for the final code
  const attempt = shown === null ? null : c.attempts[shown];
  const facts = [
    c.review?.timeComplexity && ["Time", c.review.timeComplexity],
    c.review?.spaceComplexity && ["Space", c.review.spaceComplexity],
    ["Runs", String(c.runs)],
    c.hintsTotal !== null && ["Hints used", `${c.hintsUsed} of ${c.hintsTotal}`],
  ].filter((f): f is [string, string] => Boolean(f));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-3">
          Your code
          {c.written && c.passed !== null && c.total !== null && (
            <Badge variant={scoreTone(c.passed, c.total)} className="text-sm tabular-nums">
              {c.passed} of {c.total} tests passed
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {!c.written ? (
          <p className="max-w-[65ch] text-muted-foreground">
            You didn&apos;t write any code this time. Tests count for 40% of a coding round, so even a brute-force version helps.
          </p>
        ) : (
          <>
            {c.review && <p className="max-w-[70ch] text-pretty">{c.review.summary}</p>}
            <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
              {facts.map(([label, value]) => (
                <div key={label} className="flex gap-2">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            {c.failing.length > 0 && <List title="Cases it gets wrong" items={c.failing} />}
            {c.review && c.review.issues.length > 0 && <List title="In the code" items={c.review.issues} />}
            {c.problem && <Output text={c.problem} />}

            <div className="flex flex-col gap-2">
              {c.attempts.length > 0 && (
                <div role="group" aria-label="Versions of your code" className="flex flex-wrap gap-1.5">
                  {c.attempts.map((a, i) => (
                    <Version key={i} on={shown === i} onClick={() => setShown(i)}>
                      {formatDuration(a.atMs)}, {a.passed} of {a.total}
                    </Version>
                  ))}
                  <Version on={shown === null} onClick={() => setShown(null)}>
                    Final
                  </Version>
                </div>
              )}
              <Listing code={attempt?.code ?? c.code} label={languageLabel(attempt?.language ?? c.language)} />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <h3 className="font-semibold">{title}</h3>
      <ul className="flex max-w-[65ch] list-disc flex-col gap-1 pl-5 marker:text-muted-foreground">
        {items.map((item, i) => (
          <li key={i}>{item.charAt(0).toUpperCase() + item.slice(1)}</li>
        ))}
      </ul>
    </div>
  );
}

function Version({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "h-8 rounded-md border px-2.5 text-sm tabular-nums outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/60",
        on ? "border-ring bg-accent" : "border-transparent bg-muted hover:bg-accent",
      )}
    >
      {children}
    </button>
  );
}

function Listing({ code, label }: { code: string; label: string }) {
  return (
    <pre tabIndex={0} aria-label={`Your ${label} code`} className="max-h-[32rem] overflow-auto rounded-lg bg-muted py-3 font-mono text-[13px] leading-relaxed outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60">
      {code.trimEnd().split("\n").map((line, i) => (
        <div key={i} className="flex">
          <span aria-hidden className="w-12 shrink-0 pr-4 text-right text-muted-foreground select-none">
            {i + 1}
          </span>
          <code className="pr-4">{line || " "}</code>
        </div>
      ))}
    </pre>
  );
}
