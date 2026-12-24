import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { PEER_CRITERIA, RATINGS, VERDICTS, type PeerNote, type Scorecard } from "@/lib/peer/types";
import { NotesList } from "./Notes";

/** What the person who interviewed you thought, for the candidate. */
export function PeerFeedback({ interviewer, scorecard: s, notes }: { interviewer: string; scorecard: Scorecard | null; notes: PeerNote[] }) {
  if (!s && !notes.length) return <p className="text-sm text-muted-foreground">{interviewer} hasn&apos;t shared a scorecard yet.</p>;
  return (
    <Card>
      <CardHeader>
        <CardTitle>What {interviewer} thought</CardTitle>
        {!s && <CardDescription>No scorecard yet. It shows up here once {interviewer} shares it.</CardDescription>}
        {s && (
          <CardAction>
            <Badge variant={s.verdict.endsWith("yes") ? "good" : "bad"}>Move forward: {VERDICTS.find((v) => v.value === s.verdict)!.label.toLowerCase()}</Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {s && (
          <>
            <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              {PEER_CRITERIA.map((c) => (
                <ProgressBar key={c.key} label={c.label} value={s.ratings[c.key]} max={4} tone="score" valueText={RATINGS.find((r) => r.value === s.ratings[c.key])!.label} />
              ))}
            </div>
            {(s.wentWell || s.workOn) && (
              <div className="grid gap-6 md:grid-cols-2">
                <Comment title="What went well" text={s.wentWell} />
                <Comment title="What to work on" text={s.workOn} />
              </div>
            )}
          </>
        )}
        {notes.length > 0 && (
          <details>
            <summary className="w-fit cursor-pointer text-sm font-semibold">Notes taken while you spoke</summary>
            <div className="mt-4">
              <NotesList notes={notes} />
            </div>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

function Comment({ title, text }: { title: string; text: string }) {
  if (!text) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="max-w-[65ch] text-sm whitespace-pre-line">{text}</p>
    </div>
  );
}
