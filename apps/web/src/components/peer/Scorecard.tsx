"use client";

import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Segmented, Textarea } from "@/components/ui/form";
import { MAX_COMMENT, MAX_PRIVATE_NOTES, PEER_CRITERIA, RATINGS, VERDICTS, type PeerCriterion, type Scorecard, type Verdict } from "@/lib/peer/types";
import { api } from "@/lib/resume/client";

/** The interviewer's rating. The candidate sees everything on it except the private notes. */
export function ScorecardForm({
  code,
  candidate,
  initial,
  notes,
  onNotes,
}: {
  code: string;
  candidate: string;
  initial?: Scorecard | null;
  notes: string;
  onNotes: (text: string) => void;
}) {
  const [ratings, setRatings] = useState<Partial<Record<PeerCriterion, number>>>(initial?.ratings ?? {});
  const [verdict, setVerdict] = useState<Verdict | "">(initial?.verdict ?? "");
  const [wentWell, setWentWell] = useState(initial?.wentWell ?? "");
  const [workOn, setWorkOn] = useState(initial?.workOn ?? "");
  const [state, setState] = useState<"editing" | "saving" | "saved">(initial ? "saved" : "editing");
  const [error, setError] = useState<string | null>(null);
  const missing = PEER_CRITERIA.filter((c) => !ratings[c.key]).map((c) => c.label.toLowerCase());
  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setState("editing");
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (missing.length) return setError(`Still to rate: ${missing.join(", ")}.`);
    if (!verdict) return setError("Say whether you'd move them forward.");
    setState("saving");
    setError(null);
    const got = await api(`/api/peer/${code}/scorecard`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scorecard: { ratings, verdict, wentWell, workOn }, privateNotes: notes }),
    });
    if ("error" in got) {
      setError(got.error);
      return setState("editing");
    }
    setState("saved");
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      {PEER_CRITERIA.map((c) => (
        <Segmented
          key={c.key}
          label={c.label}
          name={`rate-${c.key}`}
          value={ratings[c.key] ?? 0}
          options={RATINGS as readonly { value: number; label: string }[]}
          onChange={change((v: number) => setRatings((r) => ({ ...r, [c.key]: v })))}
        />
      ))}
      <Segmented
        label="Would you move them forward?"
        name="verdict"
        value={verdict}
        options={VERDICTS as readonly { value: Verdict | ""; label: string }[]}
        onChange={change(setVerdict)}
      />
      <Field label="What went well">
        <Textarea value={wentWell} maxLength={MAX_COMMENT} rows={3} onChange={(e) => change(setWentWell)(e.target.value)} />
      </Field>
      <Field label="What to work on">
        <Textarea value={workOn} maxLength={MAX_COMMENT} rows={3} onChange={(e) => change(setWorkOn)(e.target.value)} />
      </Field>
      <Field label="Private notes" hint="Only you can see these.">
        <Textarea value={notes} maxLength={MAX_PRIVATE_NOTES} rows={3} onChange={(e) => change(onNotes)(e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={state !== "editing"}>
          {state === "saving" && <LoaderCircle aria-hidden className="animate-spin" />}
          {state === "saved" ? "Shared" : state === "saving" ? "Sharing…" : `Share with ${candidate}`}
        </Button>
        {error && (
          <p role="alert" className="text-sm font-medium text-bad">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
