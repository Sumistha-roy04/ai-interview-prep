import "server-only";
import { getDb } from "@/lib/db";
import { cleanFileName, extractResume, MIME, ResumeFileError } from "./extract";

export const MAX_RESUMES = 10;

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Stores a resume file and its text, uploaded or made by the builder. Returns its id, or a response saying what's wrong. */
export async function saveResume(owner: { id: string; email: string }, name: string, bytes: Uint8Array<ArrayBuffer>): Promise<string | Response> {
  const db = getDb();
  if ((await db.resume.count({ where: { userId: owner.id } })) >= MAX_RESUMES) {
    return fail(`You can keep ${MAX_RESUMES} resumes. Delete one to add another.`, 409);
  }
  let read: Awaited<ReturnType<typeof extractResume>>;
  try {
    read = await extractResume(bytes);
  } catch (e) {
    if (e instanceof ResumeFileError) return fail(e.message, 422);
    console.error("resume extraction failed", e instanceof Error ? e.name : typeof e);
    return fail("This file couldn't be read. Export it again and retry.", 422);
  }
  const resume = await db.$transaction(async (tx) => {
    await tx.user.upsert({ where: { id: owner.id }, create: owner, update: {} });
    // Locks the user's row, so two uploads at once can't pick the same version.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${owner.id}::uuid FOR UPDATE`;
    const last = await tx.resume.aggregate({ where: { userId: owner.id }, _max: { version: true } });
    return tx.resume.create({
      data: {
        userId: owner.id,
        fileName: cleanFileName(name, read.kind),
        parsedText: read.text,
        version: (last._max.version ?? 0) + 1,
        file: { create: { mimeType: MIME[read.kind], data: bytes } },
      },
      select: { id: true },
    });
  });
  return resume.id;
}
