import { getDb } from "@/lib/db";
import { requireJob } from "@/lib/jobs/store";

/** Deletes the job, its matches and its questions. Past interviews stay. */
export async function DELETE(_request: Request, ctx: RouteContext<"/api/jobs/[id]">) {
  const job = await requireJob((await ctx.params).id);
  if (job instanceof Response) return job;
  await getDb().jobDescription.deleteMany({ where: { id: job.id, userId: job.userId } });
  return new Response(null, { status: 204 });
}
