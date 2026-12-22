"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Segmented } from "@/components/ui/form";

/** The uploaded file beside the text we got out of it, so a badly exported resume is easy to spot. */
export function ResumePreview({ id, fileName, text }: { id: string; fileName: string; text: string }) {
  const isPdf = fileName.endsWith(".pdf");
  const [view, setView] = useState<"file" | "text">(isPdf ? "file" : "text");
  const src = `/api/resumes/${id}/file`;
  return (
    <Card className="gap-3 py-4">
      <CardContent className="flex flex-col gap-3 px-4">
        <div className="flex items-center justify-between gap-3">
          {isPdf ? (
            <Segmented
              label="Preview"
              hideLabel
              name="preview"
              value={view}
              onChange={setView}
              options={[
                { value: "file", label: "Resume" },
                { value: "text", label: "Text we read" },
              ]}
            />
          ) : (
            <p className="text-sm font-medium">Text we read</p>
          )}
          <a href={src} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ExternalLink aria-hidden /> {isPdf ? "Open" : "Download"}
          </a>
        </div>
        {view === "file" ? (
          <iframe src={`${src}#toolbar=0&navpanes=0&view=FitH`} title={fileName} className="h-[60vh] w-full rounded-md border bg-white lg:h-[72vh]" />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Resume text"
            className="h-[60vh] overflow-auto rounded-md border bg-background p-4 text-sm leading-relaxed whitespace-pre-wrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60 lg:h-[72vh]"
          >
            {text}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
