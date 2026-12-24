"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Draws the real PDF, so what's on screen is what gets sent. The old pages stay up until the new ones are ready. */
export function PdfPreview({ src, onPages }: { /** Changes after every save. */ src: string; onPages: (n: number) => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const pagesRef = useRef(onPages);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    pagesRef.current = onPages;
  });

  useEffect(() => {
    let stopped = false;
    const abort = new AbortController();
    async function draw() {
      const [{ getDocumentProxy }, res] = await Promise.all([import("unpdf"), fetch(src, { signal: abort.signal })]);
      if (!res.ok) throw new Error(`pdf: ${res.status}`);
      const pdf = await getDocumentProxy(new Uint8Array(await res.arrayBuffer()));
      try {
        const canvases: HTMLCanvasElement[] = [];
        for (let n = 1; n <= pdf.numPages; n++) {
          const page = await pdf.getPage(n);
          // Sharp on any screen: twice the size it's shown at.
          const viewport = page.getViewport({ scale: 2 });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.className = "h-auto w-full rounded-sm bg-white shadow-elevate";
          canvas.setAttribute("role", "img");
          canvas.setAttribute("aria-label", `Page ${n} of ${pdf.numPages} of your resume`);
          await page.render({ canvas, viewport }).promise;
          if (stopped) return;
          canvases.push(canvas);
        }
        holder.current?.replaceChildren(...canvases);
        pagesRef.current(pdf.numPages);
        setState("ready");
      } finally {
        await pdf.loadingTask.destroy();
      }
    }
    draw().catch((e) => {
      if (stopped) return;
      console.error("resume preview failed", e);
      setState("failed");
    });
    return () => {
      stopped = true;
      abort.abort();
    };
  }, [src]);

  return (
    <div className="relative">
      <div ref={holder} className={cn("flex flex-col gap-4", state === "loading" && "aspect-[1/1.414] animate-pulse rounded-sm bg-muted")} />
      {state === "failed" && (
        <p role="alert" className="rounded-lg border bg-card p-4 text-sm">
          The preview couldn&apos;t be drawn. Your resume is still saved, and Download still works.
        </p>
      )}
    </div>
  );
}
