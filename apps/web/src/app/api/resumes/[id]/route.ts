import { getDb } from "@/lib/db";
import { requireResume } from "@/lib/resume/store";

/** Deletes the resume, its file and its questions. Past interviews stay, without the link to the resume. */
export async function DELETE(_request: Request, ctx: RouteContext<"/api/resumes/[id]">) {
  const resume = await requireResume((await ctx.params).id);
  if (resume instanceof Response) return resume;
  await getDb().resume.deleteMany({ where: { id: resume.id, userId: resume.userId } });
  return new Response(null, { status: 204 });
}
