"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import type { RunResult, TestResult } from "@/lib/coding/types";
import { cn } from "@/lib/utils";

const HEADLINE = { timeout: "Ran out of time", crashed: "Crashed", compile_error: "It doesn't compile" } as const;

/** What the last run did: the count, any error, then each test. Give it a new `key` per run so it reselects. */
export function RunResults({ result, resultLabel = "Your result" }: { result: RunResult; /** Whose code it was. */ resultLabel?: string }) {
  const tests = result.status === "unavailable" ? [] : result.tests;
  const firstFailing = tests.findIndex((t) => !t.passed);
  const [selected, setSelected] = useState(Math.max(0, firstFailing));
  if (result.status === "unavailable") return <p className="text-sm text-muted-foreground">{result.message}</p>;

  const all = result.passed === result.total;
  const current = tests[selected];
  const headline = result.status === "finished" ? `${result.passed} of ${result.total} tests passed` : HEADLINE[result.status];
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className={cn("font-semibold", all ? "text-good" : "text-bad")}>
        {headline}
        {(result.status === "timeout" || result.status === "crashed") && `, ${result.passed} of ${result.total} tests passed`}
      </p>
      {result.message && <Output text={result.message} />}
      {tests.length > 0 && (
        <>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tests">
            {tests.map((t, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={i === selected}
                onClick={() => setSelected(i)}
                className={cn(
                  "flex h-8 items-center gap-1 rounded-md border px-2.5 outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/60",
                  i === selected ? "border-ring bg-accent" : "border-transparent bg-muted hover:bg-accent",
                )}
              >
                {t.passed ? <Check aria-hidden className="size-3.5 text-good" /> : <X aria-hidden className="size-3.5 text-bad" />}
                {testName(tests, i)}
                <span className="sr-only">{t.passed ? "passed" : "failed"}</span>
              </button>
            ))}
          </div>
          {current && <Test test={current} resultLabel={resultLabel} />}
        </>
      )}
    </div>
  );
}

function testName(tests: TestResult[], i: number): string {
  const nth = tests.slice(0, i + 1).filter((t) => t.sample === tests[i].sample).length;
  return `${tests[i].sample ? "Example" : "Hidden"} ${nth}`;
}

function Test({ test: t, resultLabel }: { test: TestResult; resultLabel: string }) {
  if (!t.sample) {
    return (
      <p className="text-muted-foreground">
        {t.passed ? "This hidden test passes." : "This hidden test fails. What kind of input haven't you tried?"}
        {t.error && ` ${t.error}.`}
      </p>
    );
  }
  const rows = [
    ["Input", t.input],
    ["Expected", t.expected],
    [resultLabel, t.error ?? t.got],
    ["Printed", t.printed],
  ] as const;
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
      {rows.map(
        ([label, value]) =>
          value !== undefined && (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className={cn("font-mono text-[13px] break-words whitespace-pre-wrap", label === resultLabel && !t.passed && "text-bad")}>{value}</dd>
            </div>
          ),
      )}
    </dl>
  );
}

export function Output({ text }: { text: string }) {
  return <pre className="max-h-40 overflow-auto rounded-md bg-muted p-3 font-mono text-[13px] leading-relaxed whitespace-pre-wrap">{text}</pre>;
}
