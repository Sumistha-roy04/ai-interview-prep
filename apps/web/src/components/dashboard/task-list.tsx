"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { setTaskDone } from "@/app/(app)/dashboard/actions";
import type { Task } from "@/lib/dashboard/plan";
import { cn } from "@/lib/utils";

export function TaskList({ tasks }: { tasks: Task[] }) {
  const [shown, tick] = useOptimistic(tasks, (list, key: string) => list.map((t) => (t.key === key ? { ...t, done: !t.done } : t)));
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const toggle = (task: Task) =>
    start(async () => {
      tick(task.key);
      setError(null);
      const res = await setTaskDone(task.key, !task.done).catch(() => null);
      if (!res?.ok) setError(res?.error ?? "That didn't save. Check your connection and try again.");
    });

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y">
        {shown.map((t) => {
          const box = cn(
            "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors [&_svg]:size-3.5",
            t.done ? "border-good bg-good text-card" : "border-input",
          );
          return (
            <li key={t.key} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              {t.completion === "manual" ? (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={t.done}
                  aria-label={t.title}
                  onClick={() => toggle(t)}
                  className={cn(
                    box,
                    "relative outline-none after:absolute after:-inset-2.5 hover:border-good focus-visible:ring-[3px] focus-visible:ring-ring/60",
                  )}
                >
                  {t.done && <Check aria-hidden strokeWidth={3} />}
                </button>
              ) : (
                <span className={cn(box, !t.done && "border-dashed")} title={t.done ? "Done" : "Ticks itself when you do the interview"}>
                  {t.done && <Check aria-hidden strokeWidth={3} />}
                  <span className="sr-only">{t.done ? "Done" : "Not done. Ticks itself when you do the interview."}</span>
                </span>
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={cn("text-sm font-medium", t.done && "text-muted-foreground line-through")}>{t.title}</span>
                <span className="text-sm text-muted-foreground">{t.detail}</span>
              </div>
              {t.href && !t.done && (
                <Link
                  href={t.href}
                  aria-label={`Open: ${t.title}`}
                  className="grid size-9 shrink-0 place-items-center rounded-md text-link outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/60"
                >
                  <ArrowRight aria-hidden className="size-4" />
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
