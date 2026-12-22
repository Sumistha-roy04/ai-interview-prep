import "server-only";
import { voiceServiceUrl } from "@/lib/env";

/**
 * Calls one of the voice service's server-to-server endpoints. SERVICE_SECRET must match the voice service's
 * when the two run on different machines; on one computer neither needs it.
 */
export async function voiceService(path: string, body: unknown, timeoutMs = 150_000): Promise<Response> {
  const secret = process.env.SERVICE_SECRET;
  return fetch(new URL(path, process.env.VOICE_SERVICE_URL || voiceServiceUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(secret ? { "x-service-secret": secret } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
}
