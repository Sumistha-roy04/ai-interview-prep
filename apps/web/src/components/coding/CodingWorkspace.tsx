"use client";

import { useState } from "react";
import { Lightbulb, LoaderCircle, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { LANGUAGES, isCodeLanguage, type CodeLanguage, type CodingProblem, type RunResult } from "@/lib/coding/types";
import { cn } from "@/lib/utils";
import { CodeEditor } from "./CodeEditor";
import { RunResults } from "./RunResults";

const KEY = "coding-language";

function savedLanguage(): CodeLanguage {
  try {
    const saved = localStorage.getItem(KEY);
    if (isCodeLanguage(saved)) return saved;
  } catch {
    // Private browsing: start with Python.
  }
  return "python";
}

/** The problem, the editor and the last run, on screen from the moment the interviewer asks the question. */
export function CodingWorkspace({
  problem,
  run,
  running,
  hintsUsed = 0,
  canAskHint = false,
  onCode,
  onRun,
  onHint,
  initial,
  className,
}: {
  problem: CodingProblem;
  run: { id: number; result: RunResult } | null;
  running: boolean;
  hintsUsed?: number;
  /** False while the interviewer is talking. */
  canAskHint?: boolean;
  onCode: (language: CodeLanguage, code: string) => void;
  onRun: () => void;
  /** Left out when a person is interviewing: they're the one to ask. */
  onHint?: () => void;
  /** Code to carry on from, after the page was reloaded. */
  initial?: { language: CodeLanguage; code: string } | null;
  className?: string;
}) {
  const [language, setLanguage] = useState<CodeLanguage>(() => initial?.language ?? savedLanguage());
  const [starters] = useState(() => (initial ? { ...problem.starters, [initial.language]: initial.code } : problem.starters));
  const hintsLeft = problem.hints - hintsUsed;

  return (
    <Card className={cn("flex animate-rise flex-col gap-0 overflow-hidden p-0", className)}>
      <section aria-label="Problem" className="flex max-h-[32%] flex-col gap-3 overflow-y-auto p-5">
        <p className="max-w-[75ch] font-semibold text-pretty">{problem.prompt}</p>
        <dl className="flex flex-col gap-1.5 text-sm">
          {problem.samples.map((s, i) => (
            <div key={i} className="flex flex-wrap items-baseline gap-x-3">
              <dt className="text-muted-foreground">Example {i + 1}</dt>
              <dd className="min-w-0 font-mono text-[13px] break-words">
                {s.input} <span className="font-sans text-muted-foreground">gives</span> {s.expected}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="flex flex-wrap items-center gap-2 border-y px-3 py-2">
        <Select
          aria-label="Language"
          className="h-9 w-auto"
          value={language}
          disabled={running}
          onChange={(e) => {
            const next = e.target.value as CodeLanguage;
            setLanguage(next);
            try {
              localStorage.setItem(KEY, next);
            } catch {
              // Private browsing: remembered until the page closes.
            }
          }}
        >
          {LANGUAGES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </Select>
        <div className="ml-auto flex items-center gap-2">
          {onHint && (
            <Button variant="outline" size="sm" onClick={onHint} disabled={hintsLeft <= 0 || !canAskHint}>
              <Lightbulb /> {hintsLeft > 0 ? `Hint (${hintsLeft} left)` : "No hints left"}
            </Button>
          )}
          <Button size="sm" onClick={onRun} disabled={running} title="Ctrl or Cmd + Enter">
            {running ? <LoaderCircle className="animate-spin" /> : <Play />} {running ? "Running…" : "Run"}
          </Button>
        </div>
      </div>

      <div className="h-96 min-h-0 lg:h-auto lg:flex-1">
        <CodeEditor language={language} starters={starters} onChange={(code) => onCode(language, code)} onRun={() => !running && onRun()} />
      </div>

      <section aria-label="Test results" aria-live="polite" className="max-h-[38%] overflow-y-auto border-t p-4">
        {run ? (
          <RunResults key={run.id} result={run.result} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Run your code to check it on the examples and {problem.hidden_tests} hidden tests.
          </p>
        )}
      </section>
    </Card>
  );
}
