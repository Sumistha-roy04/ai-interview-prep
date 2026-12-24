import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendChart } from "@/components/ui/charts";
import { ProgressBar } from "@/components/ui/progress";
import { eyeContactNote, lowPoint, postureNote, smileNote, stillNote } from "@/lib/body/notes";
import type { BodyReport } from "@/lib/body/types";
import { formatDuration } from "@/lib/interview/format";

/** What the camera showed. Kept apart from the scores: it's something to practise, not a judgement. */
export function BodySection({ body }: { body: BodyReport }) {
  const measures = [
    { label: "Eye contact", value: body.eyeContactPct, note: eyeContactNote(body) },
    { label: "Upright posture", value: body.posturePct, note: postureNote(body) },
    { label: "Sitting still", value: body.stillPct, note: stillNote(body) },
    { label: "Smiling", value: body.smilePct, note: smileNote(body) },
  ];
  const low = lowPoint(body);
  return (
    <Card>
      <CardHeader>
        <CardTitle>How you came across on camera</CardTitle>
        <CardDescription>
          Estimates, as a share of the time you were in the picture. They don&apos;t change your score.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {measures.map((m) => (
            <div key={m.label} className="flex flex-col gap-2">
              {m.value === null ? (
                <p className="flex items-baseline justify-between gap-3 text-sm text-muted-foreground">
                  <span>{m.label}</span>
                  <span>Not measured</span>
                </p>
              ) : (
                <ProgressBar label={m.label} value={m.value} />
              )}
              <p className="text-sm text-muted-foreground">{m.note}</p>
            </div>
          ))}
        </div>
        {body.timeline.length >= 3 && (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Through the interview</h3>
            <TrendChart
              title="Eye contact and upright posture through the interview"
              data={body.timeline.map((p) => ({ label: formatDuration(p.atMs), eye: p.eyeContact, posture: p.posture }))}
              series={[
                { key: "eye", name: "Eye contact" },
                { key: "posture", name: "Upright posture" },
              ]}
              unit="%"
              height={200}
            />
          </div>
        )}
        {(low || body.outOfViewPct >= 15) && (
          <p className="max-w-[70ch] text-sm text-muted-foreground">
            {low && `You looked away most around ${formatDuration(low.atMs)}. `}
            {body.outOfViewPct >= 15 &&
              `Your face was out of view ${body.outOfViewPct}% of the time, so move the camera or add light for a better reading.`}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
