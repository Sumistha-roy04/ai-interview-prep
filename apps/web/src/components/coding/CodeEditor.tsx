"use client";

import { useEffect, useRef, useState } from "react";
import type { editor } from "monaco-editor";
import { Skeleton } from "@/components/ui/page";
import type { CodeLanguage } from "@/lib/coding/types";
import { currentTheme, subscribeTheme } from "@/lib/theme";

const themeName = () => (currentTheme() === "dark" ? "room-dark" : "room-light");

/** The Monaco editor, loaded only when a coding problem is on screen. Switching language keeps each one's draft and undo. */
export function CodeEditor({
  language,
  starters,
  onChange,
  onRun,
}: {
  language: CodeLanguage;
  starters: Record<CodeLanguage, string>;
  onChange: (code: string) => void;
  /** Ctrl or Cmd with Enter. */
  onRun: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onChange, onRun });
  useEffect(() => {
    callbacks.current = { onChange, onRun };
  });
  const [show, setShow] = useState<((language: CodeLanguage) => void) | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let cleanUp = () => {};
    import("./monaco")
      .then(({ monaco }) => {
        if (cancelled || !host.current) return;
        const models = new Map<CodeLanguage, editor.ITextModel>();
        const instance = monaco.editor.create(host.current, {
          model: null,
          theme: themeName(),
          automaticLayout: true,
          minimap: { enabled: false },
          fontSize: 14,
          lineHeight: 22,
          padding: { top: 12, bottom: 12 },
          scrollBeyondLastLine: false,
          overviewRulerLanes: 0,
          tabSize: 4,
          ariaLabel: "Code editor. Press Control M to make Tab move focus.",
        });
        instance.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => callbacks.current.onRun());
        instance.onDidChangeModelContent(() => callbacks.current.onChange(instance.getValue()));
        const stopTheme = subscribeTheme(() => monaco.editor.setTheme(themeName()));
        cleanUp = () => {
          stopTheme();
          instance.dispose();
          models.forEach((m) => m.dispose());
        };
        setShow(() => (next: CodeLanguage) => {
          let model = models.get(next);
          if (!model) {
            model = monaco.editor.createModel(starters[next], next);
            models.set(next, model);
          }
          instance.setModel(model);
          callbacks.current.onChange(model.getValue());
        });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      cleanUp();
    };
  }, [starters]);

  useEffect(() => show?.(language), [show, language]);

  return (
    <div className="relative h-full min-h-0">
      <div ref={host} className="absolute inset-0" />
      {!show && !failed && <Skeleton className="absolute inset-3" />}
      {failed && (
        <p role="alert" className="p-4 text-sm">
          The editor couldn&apos;t be loaded. Check your connection, then leave and join again. You can still talk through your solution.
        </p>
      )}
    </div>
  );
}
