"use client";

import { useState, useTransition } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { updatePlan } from "@/app/(app)/plan/actions";
import { Button } from "@/components/ui/button";

/** Offers to work the days ahead out again, saying why it's worth it. */
export function UpdatePlan({ reason }: { reason: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const update = () =>
    start(async () => {
      setError(null);
      const res = await updatePlan().catch(() => null);
      if (!res?.ok) setError(res?.error ?? "That didn't work. Check your connection and try again.");
    });
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border bg-muted px-5 py-4 text-sm">
      <div className="flex max-w-[65ch] flex-col gap-0.5">
        <p>{reason}</p>
        {error && (
          <p role="alert" className="text-bad">
            {error}
          </p>
        )}
      </div>
      <Button variant="outline" onClick={update} disabled={pending}>
        {pending ? <Loader2 aria-hidden className="animate-spin" /> : <RefreshCw aria-hidden />} Update the days ahead
      </Button>
    </div>
  );
}
