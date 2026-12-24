import type { Instrumentation } from "next";
import { sentryDsn, sentryOptions } from "@/lib/monitoring/options";

export async function register() {
  if (!sentryDsn) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.init(sentryOptions);
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (!sentryDsn) return;
  const Sentry = await import("@sentry/nextjs");
  // The path is enough to find a problem; its query can hold ids.
  Sentry.captureRequestError(error, { ...request, path: request.path.split("?")[0], headers: {} }, context);
};
