import { getDb } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { redactContacts } from "@/lib/resume/extract";
import { askModel, requireResume } from "@/lib/resume/store";
import type { ResumeProfile } from "@/lib/resume/types";

/** Reads the resume into a profile. Done once: a resume that already has one costs no model call. */
export async function POST(_request: Request, ctx: RouteContext<"/api/resumes/[id]/analyze">) {
  const resume = await requireResume((await ctx.params).id);
  if (resume instanceof Response) return resume;
  if (resume.parsedJson) return Response.json({ ok: true });

  const got = await askModel<{ profile: ResumeProfile; truncated: boolean }>(resume.userId, "/resume/profile", {
    text: redactContacts(resume.parsedText ?? ""),
  });
  if (got instanceof Response) return got;
  if (!got.profile.is_resume) {
    return Response.json({ error: "This doesn't look like a resume. Delete it and upload another file." }, { status: 422 });
  }
  await getDb().resume.updateMany({
    where: { id: resume.id, userId: resume.userId },
    data: { parsedJson: { ...got.profile, truncated: got.truncated } as unknown as Prisma.InputJsonValue },
  });
  return Response.json({ ok: true });
}
