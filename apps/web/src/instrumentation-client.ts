import { sentryDsn, sentryOptions } from "@/lib/monitoring/options";

// Loaded only where error reporting is set up, so it adds nothing to the page otherwise.
if (sentryDsn) void import("@sentry/nextjs").then((Sentry) => Sentry.init(sentryOptions));
