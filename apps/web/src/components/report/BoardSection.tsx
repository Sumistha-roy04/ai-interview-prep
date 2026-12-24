"use client";

import { useEffect, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/page";
import { readBoard, type Drawn } from "@/lib/board/read-board";
import type { BoardElement } from "@/lib/board/types";
import type { BoardReport } from "@/lib/report/types";
import { currentTheme, subscribeTheme } from "@/lib/theme";
import { Points } from "./Points";

/** The whiteboard from a system design round as it was at the end, and what an interviewer would say about it. */
export function BoardSection({ board: b }: { board: BoardReport }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your whiteboard</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {b.review && <p className="max-w-[70ch] text-pretty">{b.review.summary}</p>}
        {b.elements.length > 0 && <Drawing elements={b.elements} />}
        {b.review && (b.review.strengths.length > 0 || b.review.gaps.length > 0) && (
          <div className="grid gap-6 md:grid-cols-2">
            <Points title="What holds up" items={b.review.strengths} />
            <Points title="Where it would break or needs more" items={b.review.gaps} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** A read-only picture of a board. */
export function Drawing({ elements, label = "Your drawing" }: { elements: BoardElement[]; label?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "shown" | "failed">("loading");

  useEffect(() => {
    let run = 0;
    const draw = async () => {
      const mine = ++run;
      try {
        const { drawingToSvg } = await import("@/components/board/excalidraw");
        const svg = await drawingToSvg(elements, currentTheme() === "dark");
        if (mine !== run || !host.current) return;
        svg.setAttribute("class", "mx-auto h-auto max-h-[34rem] max-w-full");
        host.current.replaceChildren(svg);
        setState("shown");
      } catch {
        if (mine === run) setState("failed");
      }
    };
    void draw();
    const stop = subscribeTheme(() => void draw());
    return () => {
      run = -1;
      stop();
    };
  }, [elements]);

  if (state === "failed") return <p className="text-sm text-muted-foreground">The drawing couldn&apos;t be shown.</p>;
  const { components, connections } = readBoard(elements as unknown as Drawn[]);
  const names = components.map((c) => c.label || "unnamed box").join(", ");
  const arrows = connections.map((c) => `${c.source || "unnamed box"} to ${c.target || "unnamed box"}`).join(", ");
  return (
    <div className="relative rounded-lg border bg-muted/40 p-2">
      <div ref={host} role="img" aria-label={`${label}. ${names && `Boxes: ${names}. `}${arrows && `Arrows: ${arrows}.`}`} className="min-h-40" />
      {state === "loading" && <Skeleton className="absolute inset-2" />}
    </div>
  );
}
