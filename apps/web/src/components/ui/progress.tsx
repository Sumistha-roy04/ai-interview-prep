import * as React from "react";
import { scoreTone, scoreWord, type ScoreTone } from "@/lib/score";
import { cn } from "@/lib/utils";

type Tone = ScoreTone | "neutral";

const FILL: Record<Tone, string> = { good: "bg-good", warn: "bg-warn-fill", bad: "bg-bad", neutral: "bg-chart-1" };
const STROKE: Record<Tone, string> = {
  good: "stroke-good",
  warn: "stroke-warn-fill",
  bad: "stroke-bad",
  neutral: "stroke-chart-1",
};

const clampPct = (value: number, max: number) => Math.min(100, Math.max(0, (value / max) * 100 || 0));

/** Horizontal meter. Leave `tone` out for plain progress; pass "score" to colour it by how good the value is. */
export function ProgressBar({
  value,
  max = 100,
  label,
  valueText,
  tone = "neutral",
  className,
}: {
  value: number;
  max?: number;
  label: React.ReactNode;
  valueText?: string;
  tone?: Tone | "score";
  className?: string;
}) {
  const id = React.useId();
  const t = tone === "score" ? scoreTone(value, max) : tone;
  const text = valueText ?? `${Math.round(clampPct(value, max))}%`;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span id={id}>{label}</span>
        <span className="font-semibold tabular-nums">{text}</span>
      </div>
      <div
        role="progressbar"
        aria-labelledby={id}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuetext={tone === "score" ? `${text}, ${scoreWord(value, max)}` : text}
        className="relative h-2 overflow-hidden rounded-full"
      >
        <div className={cn("absolute inset-0 opacity-20", FILL[t])} />
        <div
          className={cn("relative h-full origin-left rounded-full transition-[width] duration-500", FILL[t])}
          style={{ width: `${clampPct(value, max)}%`, animation: "grow-x 0.8s cubic-bezier(0.2,0.7,0.2,1) both" }}
        />
      </div>
    </div>
  );
}

/** Circular score. `value={null}` draws an empty ring with a dash, for "not measured yet". */
export function ScoreRing({
  value,
  max = 100,
  label,
  size = 160,
  showWord = true,
  className,
}: {
  value: number | null;
  max?: number;
  label: string;
  size?: number;
  showWord?: boolean;
  className?: string;
}) {
  const stroke = size >= 120 ? 12 : size >= 72 ? 8 : 5;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const tone: Tone = value === null ? "neutral" : scoreTone(value, max);
  const said = value === null ? `${label}: not scored yet` : `${label}: ${value} out of ${max}, ${scoreWord(value, max)}`;
  return (
    <div
      role="img"
      aria-label={said}
      className={cn("relative grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
    >
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" fill="none" strokeWidth={stroke}>
        <circle cx={size / 2} cy={size / 2} r={r} className={cn("opacity-20", STROKE[tone])} />
        {value !== null && value > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            strokeLinecap="round"
            className={cn("transition-[stroke-dashoffset] duration-700", STROKE[tone])}
            style={
              {
                "--ring-length": length,
                strokeDasharray: length,
                strokeDashoffset: length * (1 - clampPct(value, max) / 100),
                animation: "ring-in 1s cubic-bezier(0.2,0.7,0.2,1) both",
              } as React.CSSProperties
            }
          />
        )}
      </svg>
      <div className="flex flex-col items-center text-center leading-none">
        <span className="font-semibold" style={{ fontSize: size * 0.3 }}>
          {value ?? "–"}
        </span>
        {size >= 120 && (
          <span className="mt-1.5 text-xs text-muted-foreground">
            {value === null ? "Not scored yet" : showWord ? scoreWord(value, max) : `out of ${max}`}
          </span>
        )}
      </div>
    </div>
  );
}

/** A labelled number with an optional change against a named period. */
export function Stat({
  label,
  value,
  unit,
  delta,
  deltaLabel,
  higherIsBetter = true,
  className,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  delta?: number | null;
  deltaLabel?: string;
  higherIsBetter?: boolean;
  className?: string;
}) {
  const better = delta ? delta > 0 === higherIsBetter : null;
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-3xl font-semibold tracking-tight">
        {value}
        {unit && <span className="ml-1 text-base font-normal text-muted-foreground">{unit}</span>}
      </span>
      {delta !== undefined && delta !== null && (
        <span className={cn("text-sm", better === null ? "text-muted-foreground" : better ? "text-good" : "text-bad")}>
          {delta > 0 ? "▲ +" : delta < 0 ? "▼ −" : ""}
          {delta === 0 ? "No change" : Math.abs(delta)} {deltaLabel}
        </span>
      )}
    </div>
  );
}
