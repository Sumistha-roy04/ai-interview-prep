import { voiceServiceUrl } from "@/lib/env";
import { langOf } from "./hindi";
import type { WordTimings } from "./timing";

export type TtsResponse = WordTimings & {
  audio_b64: string;
  sample_rate: number;
  provider: string;
  synth_ms: number;
};

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/** Calls the Python voice service. Returns null when it is not running, so the UI can fall back. */
export async function synthesize(text: string, signal?: AbortSignal): Promise<TtsResponse | null> {
  try {
    const res = await fetch(`${voiceServiceUrl}/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, language: langOf(text) ?? "en" }),
      signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as TtsResponse;
  } catch {
    return null;
  }
}
