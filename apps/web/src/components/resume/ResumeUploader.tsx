"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, postJson } from "@/lib/resume/client";
import { MAX_FILE_BYTES } from "@/lib/resume/types";

type Step = "idle" | "uploading" | "reading";
const STEP_TEXT: Record<Exclude<Step, "idle">, string> = {
  uploading: "Uploading your resume…",
  reading: "Reading it the way an interviewer would. This can take up to a minute…",
};

export function ResumeUploader() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>("idle");
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const busy = step !== "idle";

  async function upload(file: File | undefined) {
    if (!file || busy) return;
    if (file.size > MAX_FILE_BYTES) return setError("Files can be up to 4 MB.");
    setError(null);
    setStep("uploading");
    const form = new FormData();
    form.set("file", file);
    const saved = await api<{ id: string }>("/api/resumes", { method: "POST", body: form });
    if ("error" in saved) {
      setError(saved.error);
      setStep("idle");
      return;
    }
    setStep("reading");
    // The file is stored either way; if reading fails, the resume's page offers to try again.
    await postJson(`/api/resumes/${saved.data.id}/analyze`);
    router.push(`/resume/${saved.data.id}`);
  }

  return (
    <div className="flex flex-col gap-2">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void upload(e.dataTransfer.files[0]);
        }}
        className={cn(
          "flex min-h-44 cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-input bg-card p-6 text-center transition-colors hover:bg-accent has-focus-visible:ring-[3px] has-focus-visible:ring-ring/60",
          over && "border-ring bg-accent",
          busy && "pointer-events-none",
        )}
      >
        <input
          ref={input}
          type="file"
          className="sr-only"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          disabled={busy}
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = ""; // so the same file can be picked again after an error
          }}
        />
        {busy ? <LoaderCircle aria-hidden className="size-7 animate-spin text-link" /> : <FileUp aria-hidden className="size-7 text-link" />}
        <span className="font-semibold" role="status">
          {busy ? STEP_TEXT[step] : "Drop your resume here, or click to choose it"}
        </span>
        {!busy && (
          <span className="max-w-[52ch] text-sm text-muted-foreground">
            PDF or .docx, up to 4 MB. Only you can open it. Your email, phone number and links are removed before the AI reads it.
          </span>
        )}
      </label>
      {error && (
        <p role="alert" className="text-sm font-medium text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
