"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, postJson } from "@/lib/resume/client";

/** Shown when a resume was stored but not read yet, for example because the AI limit was used up. */
export function ReadResumeButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function read() {
    setBusy(true);
    setError(null);
    const got = await postJson(`/api/resumes/${id}/analyze`);
    if ("error" in got) setError(got.error);
    else router.refresh();
    setBusy(false);
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <Button onClick={read} disabled={busy}>
        {busy && <LoaderCircle aria-hidden className="animate-spin" />}
        {busy ? "Reading…" : "Read my resume"}
      </Button>
      {error && (
        <p role="alert" className="text-sm font-medium text-bad">
          {error}
        </p>
      )}
    </div>
  );
}

/** Asks once more in place, because what it deletes can't be brought back. Then goes to `next`. */
export function DeleteButton({
  path,
  question,
  next,
  label = "Delete",
}: {
  path: string;
  question: string;
  next: string;
  label?: string;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function remove() {
    setBusy(true);
    const got = await api(path, { method: "DELETE" });
    if ("error" in got) {
      setError(got.error);
      setBusy(false);
      return;
    }
    router.push(next);
    router.refresh();
  }
  if (!asking) {
    return (
      <Button variant="ghost" onClick={() => setAsking(true)}>
        <Trash2 aria-hidden /> {label}
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span role={error ? "alert" : undefined}>{error ?? question}</span>
      <Button variant="destructive" size="sm" onClick={remove} disabled={busy}>
        {busy ? "Deleting…" : "Delete"}
      </Button>
      <Button variant="outline" size="sm" onClick={() => setAsking(false)} disabled={busy}>
        Keep it
      </Button>
    </div>
  );
}
