"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Segmented, Select } from "@/components/ui/form";
import { COMPANY_MODES, isCompanyMode, isRoundType, LANGUAGES, ROUNDS } from "@/lib/interview/modes";
import type { PeerConfig, PeerRole } from "@/lib/peer/types";
import { postJson } from "@/lib/resume/client";

const LEVELS = ["Warm-up", "Easy", "Medium", "Hard", "Very hard"];

/** Your role and the round; then you get a link to send. */
export function PeerSetup() {
  const router = useRouter();
  const [role, setRole] = useState<PeerRole>("candidate");
  const [config, setConfig] = useState<PeerConfig>({ company: "general", round: "behavioral", difficulty: 3, language: "en" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    const got = await postJson<{ code: string }>("/api/peer", { role, ...config });
    if ("error" in got) {
      setError(got.error);
      setBusy(false);
      return;
    }
    router.push(`/peer/${got.data.code}`);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Start a new one</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-2 sm:max-w-md">
          <Segmented
            label="You will be the"
            name="role"
            value={role}
            onChange={setRole}
            disabled={busy}
            options={[
              { value: "candidate", label: "Candidate" },
              { value: "interviewer", label: "Interviewer" },
            ]}
          />
          <p className="text-sm text-muted-foreground">
            {role === "candidate"
              ? "Your friend asks the questions, with a guide on their screen. You get the analysis."
              : "You get questions with notes on what a good answer covers. Your friend gets the analysis and your scorecard."}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Round">
            <Select value={config.round} disabled={busy} onChange={(e) => isRoundType(e.target.value) && setConfig({ ...config, round: e.target.value })}>
              {ROUNDS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label.replace(/ \(.*\)$/, "")}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Company style">
            <Select value={config.company} disabled={busy} onChange={(e) => isCompanyMode(e.target.value) && setConfig({ ...config, company: e.target.value })}>
              {COMPANY_MODES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Difficulty">
            <Select value={config.difficulty} disabled={busy} onChange={(e) => setConfig({ ...config, difficulty: Number(e.target.value) })}>
              {LEVELS.map((label, i) => (
                <option key={label} value={i + 1}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex flex-col gap-2 sm:max-w-md">
          <Segmented
            label="You'll speak"
            name="language"
            value={config.language}
            onChange={(language) => setConfig({ ...config, language })}
            disabled={busy}
            options={LANGUAGES.map((l) => ({ value: l.id, label: l.label }))}
          />
          {config.language === "hi" && (
            <p className="text-sm text-muted-foreground">
              Speak Hindi, English or a mix. The questions and notes on screen are in English, so ask them in your own words.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" onClick={create} disabled={busy}>
            {busy && <LoaderCircle aria-hidden className="animate-spin" />}
            Make the room
          </Button>
          {error && (
            <p role="alert" className="text-sm font-medium text-bad">
              {error}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
