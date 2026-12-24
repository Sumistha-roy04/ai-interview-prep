import { Badge } from "@/components/ui/badge";
import type { NotePoint, PeerNote } from "@/lib/peer/types";
import { formatDuration } from "@/lib/interview/format";

const KIND: Record<NotePoint["kind"], { label: string; variant: "secondary" | "good" | "warn" }> = {
  said: { label: "Said", variant: "secondary" },
  strong: { label: "Strong", variant: "good" },
  unclear: { label: "Unclear", variant: "warn" },
};

/** The model's notes, one block per question, each point with the candidate's own words. */
export function NotesList({ notes, showFollowUps = false }: { notes: PeerNote[]; showFollowUps?: boolean }) {
  return (
    <ol className="flex flex-col gap-5 text-sm">
      {notes.map((n, i) => (
        <li key={i} className="flex animate-rise flex-col gap-2.5">
          <p className="font-semibold text-pretty">
            <span className="mr-2 font-normal text-muted-foreground tabular-nums">{formatDuration(n.atMs)}</span>
            {n.question || "Before the first question"}
          </p>
          <ul className="flex flex-col gap-2.5">
            {n.points.map((p, j) => (
              <li key={j} className="flex flex-col items-start gap-1">
                <Badge variant={KIND[p.kind].variant}>{KIND[p.kind].label}</Badge>
                <span>{p.text}</span>
                <q className="text-muted-foreground">{p.quote}</q>
              </li>
            ))}
          </ul>
          {showFollowUps && n.followUp && (
            <p className="rounded-lg bg-muted p-3">
              <span className="font-semibold">You could ask: </span>
              {n.followUp}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}
