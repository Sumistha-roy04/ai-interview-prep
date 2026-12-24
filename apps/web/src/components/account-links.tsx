"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

// Only decides which link to show, so the cookie being there is enough; the pages check who it belongs to.
const signedIn = () => /(?:^|;\s*)sb-[^=]+-auth-token/.test(document.cookie);
const never = () => () => {};

/** "Dashboard" and "Sign in", or just "Dashboard" for someone who already is. Keeps the pages themselves static. */
export function AccountLinks({ className }: { className: string }) {
  const known = useSyncExternalStore(never, signedIn, () => false);
  return (
    <>
      <Link href="/dashboard" className={cn(className, !known && "hidden sm:inline-flex")}>
        Dashboard
      </Link>
      {!known && (
        <Link href="/login" className={className}>
          Sign in
        </Link>
      )}
    </>
  );
}
