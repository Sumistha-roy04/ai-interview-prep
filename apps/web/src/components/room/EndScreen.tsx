"use client";

import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatDuration } from "@/lib/interview/format";

/** Takes over the page when the interview ends. */
export function EndScreen({
  interviewer,
  elapsed,
  onRestart,
}: {
  interviewer: string;
  elapsed: number;
  onRestart: () => void;
}) {
  return (
    <Card className="animate-rise">
      <CardContent className="flex flex-col items-start gap-4">
        <h2 className="text-2xl font-semibold tracking-tight">Thanks for interviewing with {interviewer}</h2>
        <p className="text-muted-foreground">Your interview lasted {formatDuration(elapsed)}.</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={onRestart}>Interview again</Button>
          <Link href="/dashboard" className={buttonVariants({ variant: "outline" })}>
            Go to dashboard
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
