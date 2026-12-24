"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/form";
import { postJson } from "@/lib/resume/client";
import type { ResumeOption } from "./JobForm";

/** Shown when this job and resume haven't been compared yet, for example because the AI limit was used up. */
export function MatchButton({ jobId, resumeId }: { jobId: string; resumeId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function match() {
    setBusy(true);
    setError(null);
    const got = await postJson(`/api/jobs/${jobId}/match`, { resumeId });
    if ("error" in got) setError(got.error);
    else router.refresh();
    setBusy(false);
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <Button onClick={match} disabled={busy}>
        {busy && <LoaderCircle aria-hidden className="animate-spin" />}
        {busy ? "Comparing…" : "Check my fit"}
      </Button>
      {error && (
        <p role="alert" className="text-sm font-medium text-bad">
          {error}
        </p>
      )}
    </div>
  );
}

export function ResumePicker({ jobId, resumes, value }: { jobId: string; resumes: ResumeOption[]; value: string }) {
  const router = useRouter();
  return (
    <Field label="Compared with">
      <Select value={value} onChange={(e) => router.push(`/jobs/${jobId}?resume=${e.target.value}`)}>
        {resumes.map((r) => (
          <option key={r.id} value={r.id}>
            {r.fileName}
          </option>
        ))}
      </Select>
    </Field>
  );
}
