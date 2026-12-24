import "server-only";
import { getDb } from "@/lib/db";
import { isUuid } from "@/lib/interview/persistence";
import { requireOwner, requireResume } from "@/lib/resume/store";
import { parseRequirements, type JobMatch } from "./types";

/** Loads a saved job only if it belongs to the caller. Someone else's looks the same as one that doesn't exist. */
export async function requireJob(id: string) {
  const owner = await requireOwner();
  if (owner instanceof Response) return owner;
  const job = isUuid(id)
    ? await getDb().jobDescription.findFirst({
        where: { id, userId: owner.id },
        select: { id: true, userId: true, company: true, title: true, rawText: true },
      })
    : null;
  return job ?? Response.json({ error: "Job not found." }, { status: 404 });
}

/** The job in the URL and the resume named in the body, both the caller's own. */
export async function requireJobAndResume(id: string, body: unknown) {
  const job = await requireJob(id);
  if (job instanceof Response) return job;
  const resumeId = (body as { resumeId?: unknown } | null)?.resumeId;
  const resume = await requireResume(typeof resumeId === "string" ? resumeId : "");
  return resume instanceof Response ? resume : { job, resume };
}

export async function loadMatch(jdId: string, resumeId: string): Promise<JobMatch | null> {
  const row = await getDb().jdMatch.findUnique({ where: { resumeId_jdId: { resumeId, jdId } } });
  return row ? { fit: row.fitScore, requirements: parseRequirements(row.requirements), missing: row.missingSkills } : null;
}
