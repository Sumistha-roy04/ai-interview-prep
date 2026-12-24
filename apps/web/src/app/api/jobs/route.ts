import { getDb } from "@/lib/db";
import { MAX_JD_CHARS, MAX_JOBS, MIN_JD_CHARS } from "@/lib/jobs/types";
import { MAX_FORM_BYTES, readJson } from "@/lib/read-json";
import { requireOwner } from "@/lib/resume/store";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Saves a pasted job description. Matching it is a separate step, so a retry needs no new paste. */
export async function POST(request: Request) {
  const owner = await requireOwner();
  if (owner instanceof Response) return owner;
  const { text } = ((await readJson(request, MAX_FORM_BYTES)) ?? {}) as { text?: unknown };
  const rawText = typeof text === "string" ? text.replace(/\u0000/g, "").trim() : "";
  if (rawText.length < MIN_JD_CHARS) return fail("Paste the whole job description, including the requirements.", 400);
  if (rawText.length > MAX_JD_CHARS) return fail("That's very long. Paste only the job description itself.", 413);

  const db = getDb();
  if ((await db.jobDescription.count({ where: { userId: owner.id } })) >= MAX_JOBS) {
    return fail(`You can keep ${MAX_JOBS} jobs. Delete one to add another.`, 409);
  }
  await db.user.upsert({ where: { id: owner.id }, create: owner, update: {} });
  const job = await db.jobDescription.create({ data: { userId: owner.id, rawText }, select: { id: true } });
  return Response.json({ id: job.id }, { status: 201 });
}
