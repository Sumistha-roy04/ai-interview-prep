import { overLimit, tooMany } from "@/lib/limits/limit";
import { saveResume } from "@/lib/resume/save";
import { requireOwner } from "@/lib/resume/store";
import { MAX_FILE_BYTES } from "@/lib/resume/types";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Stores an uploaded resume and its text. Reading it with the model is a separate step, so a retry needs no new upload. */
export async function POST(request: Request) {
  const owner = await requireOwner();
  if (owner instanceof Response) return owner;
  const wait = await overLimit("upload", { userId: owner.id });
  if (wait) return tooMany(wait);
  // Refuse a large body before reading it; the slack is for the multipart wrapping.
  if (Number(request.headers.get("content-length")) > MAX_FILE_BYTES + 10_000) return fail("Files can be up to 4 MB.", 413);
  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File) || !file.size) return fail("Choose a PDF or .docx file.", 400);
  if (file.size > MAX_FILE_BYTES) return fail("Files can be up to 4 MB.", 413);

  const id = await saveResume(owner, file.name, new Uint8Array(await file.arrayBuffer()));
  return id instanceof Response ? id : Response.json({ id }, { status: 201 });
}
