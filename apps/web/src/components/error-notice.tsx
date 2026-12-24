"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { reportError } from "@/lib/monitoring/options";

/** What the error pages show: what to do next, and a code that matches the server's log. */
export function ErrorNotice({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
    reportError(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;
  return (
    <div role="alert" className="flex flex-col items-start gap-4">
      <h1 className="text-3xl font-semibold tracking-tight">This page didn&apos;t load</h1>
      <p className="max-w-[55ch] text-muted-foreground">
        Something went wrong on our side. Your saved interviews and resumes aren&apos;t affected. Try again, and if it keeps
        happening, come back in a few minutes.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={retry}>Try again</Button>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>
          Go to the home page
        </Link>
      </div>
      {digest && <p className="text-xs text-muted-foreground">Error code: {digest}</p>}
    </div>
  );
}
