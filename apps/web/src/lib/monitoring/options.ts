import type { BrowserOptions } from "@sentry/nextjs";

export const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

/**
 * Error reports only, and only where NEXT_PUBLIC_SENTRY_DSN is set. What people say, write or upload must never leave
 * in one, so no requests, variables, console lines or screen recordings go with it.
 */
export const sentryOptions = {
  dsn: sentryDsn,
  maxBreadcrumbs: 0,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    genAI: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
  },
} satisfies BrowserOptions;

/** For the error pages. Does nothing until reporting is set up. */
export function reportError(error: unknown) {
  if (sentryDsn) void import("@sentry/nextjs").then((Sentry) => Sentry.captureException(error));
}
