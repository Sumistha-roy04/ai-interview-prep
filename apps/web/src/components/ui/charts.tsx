"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type ChartPoint = { label: string } & Record<string, number | string | null>;
export type ChartSeries = { key: string; name: string };

// Colour follows a series' place in the `series` array, so keep that order fixed when filtering.
const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];
const PAD = { top: 12, right: 16, bottom: 26, left: 34 };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

const num = (p: ChartPoint, key: string) => (typeof p[key] === "number" ? (p[key] as number) : null);

/**
 * Line ("line") or column ("column") chart over time. Up to four series on one axis; gaps where a value is null.
 * Hover, touch or arrow keys show every value at a point, and a table with the same numbers sits underneath.
 */
export function TrendChart({
  title,
  data,
  series,
  kind = "line",
  max = 100,
  height = 220,
  unit = "",
  className,
}: {
  /** Says what is plotted, for screen readers and the table caption. Put the visible heading on the card. */
  title: string;
  data: ChartPoint[];
  series: ChartSeries[];
  kind?: "line" | "column";
  max?: number;
  height?: number;
  unit?: string;
  className?: string;
}) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const clip = useId();
  const shown = series.slice(0, COLORS.length);

  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const band = data.length ? plotW / data.length : 0;
  const x = (i: number) =>
    PAD.left + (kind === "column" ? band * (i + 0.5) : data.length > 1 ? (plotW * i) / (data.length - 1) : plotW / 2);
  const y = (v: number) => PAD.top + plotH * (1 - Math.min(max, Math.max(0, v)) / max);
  const ticks = [0, max / 2, max];
  const every = Math.max(1, Math.ceil((data.length * 48) / Math.max(plotW, 1)));

  const pick = (clientX: number, box: DOMRect) => {
    const px = clientX - box.left - PAD.left;
    const i = kind === "column" ? Math.floor(px / band) : Math.round((px / plotW) * (data.length - 1));
    setActive(Math.min(data.length - 1, Math.max(0, i || 0)));
  };

  const path = (key: string) => {
    let pen = "M";
    let d = "";
    data.forEach((p, i) => {
      const v = num(p, key);
      if (v === null) pen = "M";
      else {
        d += `${pen}${x(i)},${y(v)}`;
        pen = "L";
      }
    });
    return d;
  };

  const barW = Math.min(24, Math.max(2, (band * 0.6) / shown.length - 2));

  return (
    <figure className={cn("m-0 flex min-w-0 flex-col gap-3", className)}>
      {shown.length > 1 && (
        <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {shown.map((s, i) => (
            <span key={s.key} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full" style={{ background: COLORS[i] }} />
              {s.name}
            </span>
          ))}
        </figcaption>
      )}
      <div ref={ref} className="relative min-w-0" style={{ height }}>
        {width > 0 && data.length > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`${title}. Use the left and right arrow keys to read each point.`}
            tabIndex={0}
            className="absolute inset-0 touch-pan-y rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60"
            onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={(e) => {
              const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              setActive((a) => (a === null ? data.length - 1 : Math.min(data.length - 1, Math.max(0, a + step))));
            }}
          >
            <defs>
              <clipPath id={clip}>
                <rect x={0} y={0} width={width} height={height}>
                  <animate attributeName="width" from="0" to={width} dur="0.9s" calcMode="spline" keyTimes="0;1" keySplines="0.2 0.7 0.2 1" />
                </rect>
              </clipPath>
            </defs>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" />
                <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">
                  {t}
                </text>
              </g>
            ))}
            {data.map(
              (p, i) =>
                (data.length - 1 - i) % every === 0 && (
                  <text
                    key={i}
                    x={x(i)}
                    y={height - 6}
                    textAnchor={kind === "line" && data.length > 1 ? (i === 0 ? "start" : i === data.length - 1 ? "end" : "middle") : "middle"}
                    className="fill-muted-foreground text-xs"
                  >
                    {p.label}
                  </text>
                ),
            )}
            {active !== null && kind === "line" && (
              <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} stroke="var(--muted-foreground)" />
            )}
            {active !== null && kind === "column" && (
              <rect x={PAD.left + band * active} y={PAD.top} width={band} height={plotH} fill="var(--muted)" rx={6} />
            )}
            <g clipPath={kind === "line" ? `url(#${clip})` : undefined}>
              {shown.map((s, si) =>
                kind === "line" ? (
                  <g key={s.key}>
                    <path d={path(s.key)} fill="none" stroke={COLORS[si]} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                    {data.map((p, i) => {
                      const v = num(p, s.key);
                      const alone = v !== null && (i === 0 || num(data[i - 1], s.key) === null) && (i === data.length - 1 || num(data[i + 1], s.key) === null);
                      return v !== null && (i === active || i === data.length - 1 || alone) ? (
                        <circle key={i} cx={x(i)} cy={y(v)} r={4.5} fill={COLORS[si]} stroke="var(--card)" strokeWidth={2} />
                      ) : null;
                    })}
                  </g>
                ) : (
                  data.map((p, i) => {
                    const v = num(p, s.key);
                    if (!v) return null;
                    const left = x(i) - (shown.length * (barW + 2) - 2) / 2 + si * (barW + 2);
                    const top = y(v);
                    const base = PAD.top + plotH;
                    const r = Math.min(4, barW / 2, base - top);
                    return (
                      <path
                        key={`${s.key}-${i}`}
                        d={`M${left},${base}V${top + r}Q${left},${top} ${left + r},${top}H${left + barW - r}Q${left + barW},${top} ${left + barW},${top + r}V${base}Z`}
                        fill={COLORS[si]}
                        style={{ transformOrigin: `0 ${base}px`, animation: `grow-y 0.6s cubic-bezier(0.2,0.7,0.2,1) ${i * 40}ms both` }}
                      />
                    );
                  })
                ),
              )}
            </g>
          </svg>
        )}
        {active !== null && data[active] && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 rounded-md border bg-card px-3 py-2 text-sm whitespace-nowrap shadow-elevate"
            style={x(active) > width / 2 ? { right: width - x(active) + 10 } : { left: x(active) + 10 }}
          >
            <div className="mb-1 text-muted-foreground">{data[active].label}</div>
            {shown.map((s, i) => {
              const v = num(data[active], s.key);
              return (
                <div key={s.key} className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: COLORS[i] }} />
                  <span>{s.name}</span>
                  <span className="ml-auto pl-3 font-semibold tabular-nums">{v === null ? "No data" : `${v}${unit}`}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <details className="text-sm">
        <summary className="w-fit text-muted-foreground hover:text-foreground">Show as table</summary>
        <div className="mt-2 max-h-56 overflow-auto">
          <table className="w-full text-left tabular-nums">
            <caption className="sr-only">{title}</caption>
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-1 pr-4 font-medium">When</th>
                {shown.map((s) => (
                  <th key={s.key} className="py-1 pr-4 font-medium">
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((p, i) => (
                <tr key={i} className="border-t">
                  <td className="py-1 pr-4">{p.label}</td>
                  {shown.map((s) => (
                    <td key={s.key} className="py-1 pr-4">
                      {num(p, s.key) ?? "–"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
