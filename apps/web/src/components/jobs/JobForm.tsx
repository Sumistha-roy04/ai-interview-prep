"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Select, Textarea } from "@/components/ui/form";
import { MAX_JD_CHARS, MIN_JD_CHARS } from "@/lib/jobs/types";
import { postJson } from "@/lib/resume/client";

export type ResumeOption = { id: string; fileName: string };

/** Paste a job, pick a resume, compare. */
export function JobForm({ resumes }: { resumes: ResumeOption[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [resumeId, setResumeId] = useState(resumes[0].id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (text.trim().length < MIN_JD_CHARS) return setError("Paste the whole job description, including the requirements.");
    setBusy(true);
    setError(null);
    const saved = await postJson<{ id: string }>("/api/jobs", { text });
    if ("error" in saved) {
      setError(saved.error);
      setBusy(false);
      return;
    }
    // The job is saved either way; if comparing fails, its page offers to try again.
    await postJson(`/api/jobs/${saved.data.id}/match`, { resumeId });
    router.push(`/jobs/${saved.data.id}?resume=${resumeId}`);
  }

  return (
    <Card>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Job description">
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={10}
              maxLength={MAX_JD_CHARS}
              disabled={busy}
              placeholder="Paste the whole posting, including the requirements"
            />
          </Field>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 sm:max-w-72">
              <Field label="Compare with">
                <Select value={resumeId} disabled={busy} onChange={(e) => setResumeId(e.target.value)}>
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.fileName}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Button type="submit" className="h-11" disabled={busy}>
              {busy && <LoaderCircle aria-hidden className="animate-spin" />}
              {busy ? "Comparing…" : "Check my fit"}
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-sm font-medium text-bad">
              {error}
            </p>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
