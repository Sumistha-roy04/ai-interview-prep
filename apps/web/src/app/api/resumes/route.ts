import { getDb } from "@/lib/db";
import { cleanFileName, extractResume, MIME, ResumeFileError } from "@/lib/resume/extract";
import { MAX_RESUMES, requireOwner } from "@/lib/resume/store";
import { MAX_FILE_BYTES } from "@/lib/resume/types";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Stores an uploaded resume and its text. Reading it with the model is a separate step, so a retry needs no new upload. */
export async function POST(request: Request) {
  const owner = await requireOwner();
  if (owner instanceof Response) return owner;
  // Refuse a large body before reading it; the slack is for the multipart wrapping.
  if (Number(request.headers.get("content-length")) > MAX_FILE_BYTES + 10_000) return fail("Files can be up to 4 MB.", 413);
  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File) || !file.size) return fail("Choose a PDF or .docx file.", 400);
  if (file.size > MAX_FILE_BYTES) return fail("Files can be up to 4 MB.", 413);

  const db = getDb();
  if ((await db.resume.count({ where: { userId: owner.id } })) >= MAX_RESUMES) {
    return fail(`You can keep ${MAX_RESUMES} resumes. Delete one to add another.`, 409);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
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
        fileName: cleanFileName(file.name, read.kind),
        parsedText: read.text,
        version: (last._max.version ?? 0) + 1,
        file: { create: { mimeType: MIME[read.kind], data: bytes } },
      },
      select: { id: true },
    });
  });
  return Response.json({ id: resume.id }, { status: 201 });
}
