import type { InterviewConfig } from "@/lib/interview/modes";

export type ApiResult<T> = { data: T } | { error: string };

/** A request to our own API that always resolves, with a message to show when it fails. */
export async function api<T>(path: string, init: RequestInit): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, init);
    const body = res.status === 204 ? {} : await res.json().catch(() => ({}));
    if (res.ok) return { data: body as T };
    return { error: typeof body.error === "string" ? body.error : "Something went wrong. Try again." };
  } catch {
    return { error: "No connection to the server. Check it and try again." };
  }
}

export const postJson = <T>(path: string, body: unknown = {}) =>
  api<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Asks for the plan id that starts an interview on these resume questions. */
export async function requestResumePlan(
  resumeId: string,
  questionIds: string[],
  config: Pick<InterviewConfig, "company" | "difficulty">,
): Promise<{ planId: string } | { error: string }> {
  const got = await postJson<{ planId: string }>(`/api/resumes/${resumeId}/plan`, {
    questionIds,
    company: config.company,
    difficulty: config.difficulty,
  });
  return "error" in got ? got : got.data;
}
