"use client";

import { useEffect, useRef } from "react";
import type { PeerLine } from "@/lib/peer/protocol";
import type { PeerRole } from "@/lib/peer/types";
import { langOf } from "@/lib/speech/hindi";
import { cn } from "@/lib/utils";

/** Both people's words, newest at the bottom, with what is being said right now underneath. */
export function PeerTranscript({
  lines,
  hearing,
  me,
  names,
  empty,
}: {
  lines: PeerLine[];
  hearing: Record<PeerRole, string>;
  me: PeerRole;
  names: Record<PeerRole, string>;
  empty: string;
}) {
  const list = useRef<HTMLOListElement>(null);
  const following = useRef(true);
  useEffect(() => {
    if (following.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [lines, hearing]);
  const now = (["interviewer", "candidate"] as const).filter((r) => hearing[r]);
  if (!lines.length && !now.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ol
      ref={list}
      tabIndex={0}
      aria-label="Conversation"
      onScroll={(e) => {
        const el = e.currentTarget;
        following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      }}
      className="flex max-h-80 min-h-0 flex-1 flex-col gap-4 overflow-y-auto rounded-md pr-1 text-sm leading-relaxed outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60 lg:max-h-none"
    >
      {lines.map((l) => (
        <li key={l.seq}>
          <Name role={l.role} name={l.role === me ? "You" : names[l.role]} />
          <span lang={langOf(l.text)}>{l.text}</span>
        </li>
      ))}
      {now.map((r) => (
        <li key={r} className="text-muted-foreground">
          <Name role={r} name={r === me ? "You" : names[r]} />
          <span lang={langOf(hearing[r])}>{hearing[r]}</span>
        </li>
      ))}
    </ol>
  );
}

function Name({ role, name }: { role: PeerRole; name: string }) {
  return (
    <span className="mb-0.5 flex items-center gap-2 font-semibold text-foreground">
      <span aria-hidden className={cn("size-2 rounded-full", role === "interviewer" ? "bg-chart-2" : "bg-chart-1")} />
      {name}
    </span>
  );
}
