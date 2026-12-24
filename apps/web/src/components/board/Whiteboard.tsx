"use client";

import { useEffect, useImperativeHandle, useRef, useState } from "react";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/page";
import { currentTheme, subscribeTheme, type Theme } from "@/lib/theme";
import type { BoardElement } from "@/lib/board/types";
import { cn } from "@/lib/utils";

type Lib = typeof import("./excalidraw");

export type WhiteboardHandle = {
  /** The whole drawing as a PNG in base64, or null if there's nothing on it. */
  picture: () => Promise<string | null>;
};

/** What most designs are made of, one click each, so the candidate can keep talking instead of typing names. */
const PARTS = ["Client", "Load balancer", "API server", "Database", "Cache", "Queue", "Worker", "CDN"] as const;
const STORES = new Set<string>(["Database", "Cache"]);
const SIZE = { width: 170, height: 80 };
const GAP = 60;
/** Enough detail to read handwriting; the vision model charges the same for any size. */
const PICTURE_PX = 1280;

/** The question and a shared Excalidraw board, on screen from the moment the interviewer asks the question. */
export function Whiteboard({
  prompt,
  onDraw,
  initial,
  ref,
  className,
}: {
  prompt: string;
  /** Called on every change to the drawing, but not for selecting, scrolling or zooming. */
  onDraw: (elements: readonly ExcalidrawElement[]) => void;
  /** A drawing to carry on from, after the page was reloaded. */
  initial?: BoardElement[] | null;
  ref?: React.Ref<WhiteboardHandle>;
  className?: string;
}) {
  const [lib, setLib] = useState<Lib | null>(null);
  const [failed, setFailed] = useState(false);
  const [theme, setTheme] = useState<Theme>(currentTheme);
  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  const version = useRef(0);

  useEffect(() => subscribeTheme(() => setTheme(currentTheme())), []);
  useEffect(() => {
    let gone = false;
    import("./excalidraw").then(
      (m) => !gone && setLib(m),
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
    };
  }, []);

  useImperativeHandle(ref, () => ({
    picture: async () => {
      const elements = api.current?.getSceneElements();
      if (!lib || !elements?.length) return null;
      const blob = await lib.exportToBlob({
        elements,
        files: null,
        mimeType: "image/png",
        maxWidthOrHeight: PICTURE_PX,
        exportPadding: 20,
        appState: { exportBackground: true, viewBackgroundColor: "#ffffff", exportWithDarkMode: false },
      });
      return toBase64(blob);
    },
  }), [lib]);

  const add = (label: string) => {
    const board = api.current;
    if (!lib || !board) return;
    const [part, ...text] = lib.convertToExcalidrawElements([
      { type: STORES.has(label) ? "ellipse" : "rectangle", ...freeSpot(board), ...SIZE, roughness: 0, label: { text: label, fontSize: 20 } },
    ]);
    board.updateScene({
      elements: [...board.getSceneElementsIncludingDeleted(), part, ...text],
      captureUpdate: lib.CaptureUpdateAction.IMMEDIATELY, // so undo takes it away again
    });
  };

  return (
    <Card className={cn("flex animate-rise flex-col gap-0 overflow-hidden p-0", className)}>
      <section aria-label="Question" className="p-5 pb-4">
        <p className="max-w-[75ch] font-semibold text-pretty">{prompt}</p>
      </section>
      <div role="group" aria-label="Add to the board" className="flex flex-wrap gap-1.5 border-y px-3 py-2">
        {PARTS.map((label) => (
          <button
            key={label}
            type="button"
            disabled={!lib}
            onClick={() => add(label)}
            className="flex h-8 items-center gap-1 rounded-md bg-muted px-2.5 text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60 disabled:opacity-60"
          >
            <Plus aria-hidden className="size-3.5 text-muted-foreground" /> {label}
          </button>
        ))}
      </div>
      <div className="relative h-[32rem] min-h-0 lg:h-auto lg:flex-1">
        {lib && (
          <div className="absolute inset-0">
            <lib.Excalidraw
              excalidrawAPI={(a) => {
                api.current = a;
              }}
              theme={theme}
              onChange={(elements) => {
                const now = lib.getSceneVersion(elements);
                if (now === version.current) return;
                version.current = now;
                onDraw(elements);
              }}
              initialData={{ elements: (initial ?? []) as unknown as ExcalidrawElement[], appState: { currentItemRoughness: 0, viewBackgroundColor: "transparent" } }}
              UIOptions={{
                canvasActions: { loadScene: false, export: false, saveToActiveFile: false, saveAsImage: false, toggleTheme: false, changeViewBackgroundColor: false },
                tools: { image: false },
              }}
              aiEnabled={false}
              validateEmbeddable={false}
            >
              {/* Without this, Excalidraw's own menu shows links to its site. */}
              <lib.MainMenu>
                <lib.MainMenu.DefaultItems.ClearCanvas />
                <lib.MainMenu.DefaultItems.Help />
              </lib.MainMenu>
            </lib.Excalidraw>
          </div>
        )}
        {!lib && !failed && <Skeleton className="absolute inset-3" />}
        {failed && (
          <p role="alert" className="p-4 text-sm">
            The whiteboard couldn&apos;t be loaded. Check your connection, then leave and join again. You can still talk through your design.
          </p>
        )}
      </div>
    </Card>
  );
}

/** The first place on screen, reading left to right, where a new part doesn't cover anything. */
function freeSpot(board: ExcalidrawImperativeAPI): { x: number; y: number } {
  const { scrollX, scrollY, width, height, zoom } = board.getAppState();
  const drawn = board.getSceneElements();
  // Leaves room for Excalidraw's toolbar at the top.
  const [left, top] = [GAP - scrollX, 110 / zoom.value - scrollY];
  const columns = Math.max(1, Math.floor((width / zoom.value - GAP) / (SIZE.width + GAP)));
  const rows = Math.max(1, Math.floor((height / zoom.value - 110 / zoom.value) / (SIZE.height + GAP)));
  for (let i = 0; i < columns * rows; i++) {
    const x = left + (i % columns) * (SIZE.width + GAP);
    const y = top + Math.floor(i / columns) * (SIZE.height + GAP);
    const taken = drawn.some((e) => e.x < x + SIZE.width + 10 && e.x + e.width > x - 10 && e.y < y + SIZE.height + 10 && e.y + e.height > y - 10);
    if (!taken) return { x, y };
  }
  return { x: left + 24, y: top + 24 };
}

function toBase64(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}
