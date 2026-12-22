import type { CompanyMode } from "@/lib/interview/modes";

/** Which character plays each interviewer. "general" shares Maya with Google, like the voice service. */
const CAST: Record<CompanyMode, string> = {
  google: "maya",
  microsoft: "sarah",
  amazon: "nicole",
  startup: "jess",
  general: "maya",
};

export function avatarUrlFor(company: CompanyMode): string {
  return process.env.NEXT_PUBLIC_AVATAR_URL || `/avatars/${CAST[company]}.glb`;
}

/** Head-and-shoulders still of the interviewer, on a transparent background. */
export function portraitFor(company: CompanyMode): string {
  return `/interviewers/${CAST[company]}.webp`;
}
