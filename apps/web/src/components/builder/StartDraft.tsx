"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { postJson } from "@/lib/resume/client";

/** Opens the builder on a new resume, filled in from an uploaded one or blank. */
export function StartDraft({ resumeId, label }: { resumeId?: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function start() {
    setBusy(true);
    setError(null);
    const got = await postJson<{ id: string }>("/api/resume-drafts", { resumeId });
    if ("error" in got) {
      setError(got.error);
      setBusy(false);
    } else router.push(`/resume/builder/${got.data.id}`);
  }
  return (
    <div className="flex flex-col gap-1.5">
      <Button variant="outline" onClick={start} disabled={busy}>
        {busy ? <LoaderCircle aria-hidden className="animate-spin" /> : <PenLine aria-hidden />} {label}
      </Button>
      {error && (
        <p role="alert" className="max-w-[40ch] text-sm font-medium text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
