"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { currentTheme, setTheme, subscribeTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

export function ThemeToggle({ className, showLabel = false }: { className?: string; showLabel?: boolean }) {
  const theme = useSyncExternalStore<Theme>(subscribeTheme, currentTheme, () => "light");
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      onClick={() => setTheme(next)}
      className={cn(
        "inline-flex h-10 min-w-10 items-center justify-center gap-3 rounded-md outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/60 [&_svg]:size-5 [&_svg]:shrink-0",
        className,
      )}
    >
      {theme === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}
      {showLabel && <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>}
    </button>
  );
}
