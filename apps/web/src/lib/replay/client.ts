import { postJson } from "@/lib/resume/client";
import { createClient } from "@/lib/supabase/client";
import type { Clip } from "./call-recording";
import { RECORDINGS_BUCKET, recordingPath } from "./types";

/** Uploads a clip to the signed-in person's own folder and links it to the interview. Safe to call again after a failure. */
export async function saveRecording(sessionId: string, clip: Clip, interviewStart: number): Promise<boolean> {
  const supabase = createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) return false;
  const { error } = await supabase.storage
    .from(RECORDINGS_BUCKET)
    .upload(recordingPath(user.id, sessionId, clip.ext), clip.blob, { contentType: clip.blob.type });
  // Already there: an earlier try got this far and only the link is missing.
  if (error && !/exists|duplicate/i.test(error.message)) {
    console.error("recording upload failed:", error.message);
    return false;
  }
  const linked = await postJson(`/api/interviews/${sessionId}/recording`, {
    ext: clip.ext,
    offsetMs: Math.max(0, clip.startedAt - interviewStart),
  });
  return "data" in linked;
}

/** Downloads a recording whole. Browser recordings have no index, so jumping around only works on a complete file. */
export async function fetchRecording(path: string): Promise<Blob | null> {
  const { data } = (await createClient()?.storage.from(RECORDINGS_BUCKET).download(path)) ?? { data: null };
  return data;
}
