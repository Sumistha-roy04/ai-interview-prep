import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { cardDate, cardStyle, cardTitle, DIFFICULTY_LABEL } from "@/lib/share/card";
import { loadCard } from "@/lib/share/store";
import { scoreTone } from "@/lib/score";

export const alt = "Mock interview report card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// The interview room's colours, as in globals.css (dark).
const C = { wall: "#12383d", deep: "#0b2427", line: "#2b595e", text: "#f3efe6", soft: "#a9c3c3", good: "#4cc79a", warn: "#f2b04c", bad: "#f0846a" };

const fonts = Promise.all(
  (
    [
      ["Funnel Display", 600, join(process.cwd(), "assets/fonts/FunnelDisplay-SemiBold.ttf")],
      ["Funnel Sans", 400, join(process.cwd(), "assets/fonts/FunnelSans-Regular.ttf")],
      ["Funnel Sans", 600, join(process.cwd(), "assets/fonts/FunnelSans-SemiBold.ttf")],
    ] as const
  ).map(async ([name, weight, path]) => ({ name, weight, style: "normal" as const, data: await readFile(path) })),
);

/** The picture LinkedIn and chat apps show for a shared report card. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const card = await loadCard((await params).slug);
  if (!card) return new Response("Not found", { status: 404 });
  const tone = C[scoreTone(card.overall)];
  const radius = 128;
  const round = 2 * Math.PI * radius;
  const facts = [cardStyle(card.company), DIFFICULTY_LABEL[card.difficulty - 1], cardDate(card.date)].filter(Boolean).join("  ·  ");
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", backgroundColor: C.wall, color: C.text, fontFamily: "Funnel Sans", padding: "56px 64px 0" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontFamily: "Funnel Display", fontSize: 30 }}>
          <svg width="48" height="48" viewBox="0 0 32 32">
            <rect width="32" height="32" rx="8" fill="#1d4a50" />
            <path d="M12 7h8l3.5 9h-15z" fill="#f5b041" />
            <path d="M16 16v7" stroke="#f3efe6" strokeWidth="2" />
            <path d="M7 24h18" stroke="#f3efe6" strokeWidth="2" strokeLinecap="round" />
          </svg>
          Interview Room
        </div>
        <div style={{ display: "flex", flex: 1, alignItems: "center", gap: 64 }}>
          <div style={{ position: "relative", display: "flex", width: 290, height: 290, alignItems: "center", justifyContent: "center" }}>
            <svg width="290" height="290" viewBox="0 0 290 290" style={{ position: "absolute", top: 0, left: 0 }}>
              <circle cx="145" cy="145" r={radius} fill="none" stroke={C.line} strokeWidth="22" />
              <circle
                cx="145" cy="145" r={radius} fill="none" stroke={tone} strokeWidth="22" strokeLinecap="round"
                strokeDasharray={`${(card.overall / 100) * round} ${round}`} transform="rotate(-90 145 145)"
              />
            </svg>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
              <div style={{ fontFamily: "Funnel Display", fontSize: 96, lineHeight: 1 }}>{String(card.overall)}</div>
              <div style={{ fontSize: 24, color: C.soft, marginTop: 6 }}>out of 100</div>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            {card.name ? <div style={{ fontSize: 34, fontWeight: 600, color: tone, marginBottom: 6 }}>{card.name.length > 32 ? `${card.name.slice(0, 31)}…` : card.name}</div> : null}
            <div style={{ fontFamily: "Funnel Display", fontSize: 60, lineHeight: 1.08, letterSpacing: -1 }}>{cardTitle(card)}</div>
            <div style={{ fontSize: 26, color: C.soft, marginTop: 14 }}>{facts}</div>
            <div style={{ display: "flex", flexWrap: "wrap", columnGap: 40, rowGap: 18, marginTop: 34 }}>
              {card.parts.map((p) => (
                <div key={p.label} style={{ display: "flex", flexDirection: "column", width: 300 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24 }}>
                    <span>{p.label}</span>
                    <span style={{ fontWeight: 600 }}>{String(p.value)}</span>
                  </div>
                  <div style={{ display: "flex", height: 10, borderRadius: 5, backgroundColor: C.line, marginTop: 8 }}>
                    <div style={{ display: "flex", width: `${p.value}%`, borderRadius: 5, backgroundColor: C[scoreTone(p.value)] }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", margin: "0 -64px", padding: "18px 64px", backgroundColor: C.deep, fontSize: 22, color: C.soft }}>
          AI mock interview, taken for practice. Not given by or linked to any company.
        </div>
      </div>
    ),
    // Short, so the picture goes away soon after someone stops sharing.
    { ...size, fonts: await fonts, headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } },
  );
}
