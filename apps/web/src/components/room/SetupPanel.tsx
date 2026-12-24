"use client";

import Image from "next/image";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Segmented, Select } from "@/components/ui/form";
import { topicLabel } from "@/lib/dashboard/labels";
import { COMPANY_MODES, LANGUAGES, PERSONAS, ROUNDS, canBeQuick, interviewerFor, roundMinutes, type InterviewConfig } from "@/lib/interview/modes";
import { portraitFor } from "./interviewer-cast";

const LEVELS = ["Warm-up", "Easy", "Medium", "Hard", "Very hard"];

const choice =
  "flex cursor-pointer rounded-lg border border-input transition-colors hover:bg-accent has-checked:border-ring has-checked:bg-accent has-checked:ring-1 has-checked:ring-ring has-focus-visible:ring-[3px] has-focus-visible:ring-ring/60 has-disabled:cursor-default has-disabled:opacity-60";

export function SetupPanel({
  config,
  onChange,
  canRecord,
  record,
  onRecord,
  joining,
  ready,
  onJoin,
}: {
  config: InterviewConfig;
  onChange: (c: InterviewConfig) => void;
  /** Signed in, so there is an account to save a recording to. */
  canRecord: boolean;
  record: boolean;
  onRecord: (on: boolean) => void;
  joining: boolean;
  ready: boolean;
  onJoin: () => void;
}) {
  const company = COMPANY_MODES.find((c) => c.id === config.company)!;
  return (
    <div className="flex flex-col gap-5">
      <fieldset disabled={joining} className="min-w-0">
        <legend className="mb-1.5 text-sm font-medium">Company</legend>
        <div className="grid grid-cols-5 gap-1.5">
          {COMPANY_MODES.map((c) => (
            <label key={c.id} className={`${choice} min-w-0 flex-col items-center overflow-hidden pb-1.5`}>
              <input
                type="radio"
                name="company"
                className="sr-only"
                checked={config.company === c.id}
                onChange={() => onChange({ ...config, company: c.id })}
              />
              <span className="w-full bg-[#2f5a5e]">
                <Image src={portraitFor(c.id)} alt="" width={96} height={96} className="aspect-square w-full object-cover" />
              </span>
              <span className="mt-1.5 max-w-full truncate px-0.5 text-xs font-medium">{c.label}</span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">{company.interviewer}.</span> {company.blurb}.
        </p>
      </fieldset>

      {config.resume ? (
        <div className="flex items-center gap-3 rounded-lg border border-input p-3">
          <FileText aria-hidden className="size-5 shrink-0 text-link" />
          <div className="min-w-0 text-sm">
            <p className="truncate font-semibold">{config.resume.job ?? config.resume.fileName}</p>
            <p className="text-muted-foreground">
              {config.resume.questionIds.length} {config.resume.questionIds.length === 1 ? "question" : "questions"}{" "}
              {config.resume.job ? "for this job and your resume" : "from your resume"}
            </p>
          </div>
        </div>
      ) : (
        <fieldset disabled={joining} className="min-w-0">
          <legend className="mb-1.5 text-sm font-medium">Round</legend>
          <div className="grid grid-cols-2 gap-1.5">
            {ROUNDS.map((r) => (
              <label key={r.id} className={`${choice} min-h-11 items-center px-3 py-1.5`}>
                <input
                  type="radio"
                  name="round"
                  className="sr-only"
                  checked={config.round === r.id}
                  onChange={() => onChange({ ...config, round: r.id, topic: undefined, quick: config.quick && canBeQuick(r.id) })}
                />
                {/* The part in brackets is in the description below. */}
                <span className="text-sm font-medium">{r.label.replace(/ \(.*\)$/, "")}</span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {config.quick ? "2 questions with follow-ups, then your analysis" : ROUNDS.find((r) => r.id === config.round)?.blurb}.
          </p>
          {config.topic && (
            <p className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-muted py-1 pr-1 pl-3 text-sm">
              <span>
                Includes a question on <span className="font-semibold">{topicLabel(config.topic)}</span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => onChange({ ...config, topic: undefined })}>
                Any topic
              </Button>
            </p>
          )}
        </fieldset>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="Difficulty">
          <Select
            value={config.difficulty}
            disabled={joining}
            onChange={(e) => onChange({ ...config, difficulty: Number(e.target.value) })}
          >
            {LEVELS.map((label, i) => (
              <option key={label} value={i + 1}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        {!config.resume && canBeQuick(config.round) && (
          <Segmented
            label="Length"
            name="length"
            value={config.quick ? "quick" : "full"}
            onChange={(length) => onChange({ ...config, quick: length === "quick" })}
            disabled={joining}
            options={[
              { value: "quick", label: "5 min" },
              { value: "full", label: "10 min" },
            ]}
          />
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-3">
          <Segmented
            label="Interviewer"
            name="persona"
            value={config.persona}
            onChange={(persona) => onChange({ ...config, persona })}
            disabled={joining}
            options={PERSONAS.map((p) => ({ value: p.id, label: p.label }))}
          />
          <Segmented
            label="Language"
            name="language"
            value={config.language}
            onChange={(language) => onChange({ ...config, language })}
            disabled={joining}
            options={LANGUAGES.map((l) => ({ value: l.id, label: l.label }))}
          />
        </div>
        {config.language === "hi" && (
          <p className="text-sm text-muted-foreground">
            {company.interviewer} will speak Hindi, with technical words in English. Answer in Hindi, English or a mix. Your
            feedback is in English, with sample answers in Hindi.
          </p>
        )}
        {config.persona === "stress" && (
          <p className="text-sm text-muted-foreground">
            {company.interviewer} will interrupt, doubt your answers and push back, even when you&apos;re right. Stay calm and
            defend what you believe.
          </p>
        )}
      </div>

      {canRecord && (
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4 shrink-0 accent-primary"
            checked={record}
            disabled={joining}
            onChange={(e) => onRecord(e.target.checked)}
          />
          <span className="flex flex-col gap-0.5">
            <span className="font-medium">Record this interview</span>
            <span className="text-muted-foreground">Watch it back with your weak answers marked. Only you can see it, and you can delete it.</span>
          </span>
        </label>
      )}

      <div className="flex flex-col gap-2.5">
        <Button size="lg" onClick={onJoin} disabled={joining || !ready}>
          {joining ? "Connecting…" : ready ? "Join interview" : `${interviewerFor(config.company)} is on the way…`}
        </Button>
        <p className="text-sm text-muted-foreground">
          Takes about {roundMinutes(config.round, config.quick)} minutes. Answer out loud, with headphones if you can, or type.{" "}
          {record && canRecord ? "The video is saved to your account when you finish." : "Your video never leaves this device."} The transcript is saved, with numbers for how you
          spoke and sat, but no sound or video; turn the camera off to skip the second.
        </p>
      </div>
    </div>
  );
}
