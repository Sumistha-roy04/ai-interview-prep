import type { Prisma } from "@/generated/prisma/client";
import { draftFromResume, emptyDraft, MAX_DRAFTS, parseDraft } from "@/lib/builder/draft";
import { applyRewrites, loadReview } from "@/lib/builder/store";
import { getDb } from "@/lib/db";
import { MAX_FORM_BYTES, readJson } from "@/lib/read-json";
import { atsView } from "@/lib/resume/ats";
import { asProfile, requireOwner, requireResume } from "@/lib/resume/store";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Starts a resume in the builder: from an uploaded one, with any rewrites that were picked, or blank. */
export async function POST(request: Request) {
  const owner = await requireOwner();
  if (owner instanceof Response) return owner;
  const body = ((await readJson(request, MAX_FORM_BYTES)) ?? {}) as { resumeId?: unknown; lines?: unknown };
  const db = getDb();
  if ((await db.resumeDraft.count({ where: { userId: owner.id } })) >= MAX_DRAFTS) {
    return fail(`You can keep ${MAX_DRAFTS} resumes in the builder. Delete one to start another.`, 409);
  }

  let draft = parseDraft({ ...emptyDraft(), email: owner.email });
  let title = "New resume";
  let resumeId: string | null = null;
  if (body.resumeId !== undefined) {
    const resume = typeof body.resumeId === "string" ? await requireResume(body.resumeId) : fail("Resume not found.", 404);
    if (resume instanceof Response) return resume;
    const profile = asProfile(resume.parsedJson);
    if (!profile) return fail("This resume hasn't been read yet. Open it under Resume first.", 409);
    const file = await db.resumeFile.findUnique({ where: { resumeId: resume.id }, select: { data: true } });
    draft = draftFromResume(profile, file ? ((await atsView(new Uint8Array(file.data)))?.fields ?? null) : null);
    if (Array.isArray(body.lines) && body.lines.length) {
      const picked = new Set(body.lines);
      draft = applyRewrites(draft, ((await loadReview(resume.id))?.lines ?? []).filter((_, i) => picked.has(i)));
    }
    title = resume.fileName.replace(/\.[a-z]+$/i, "");
    resumeId = resume.id;
  }
  await db.user.upsert({ where: { id: owner.id }, create: owner, update: {} });
  const { id } = await db.resumeDraft.create({
    data: { userId: owner.id, resumeId, title, content: draft as unknown as Prisma.InputJsonValue },
    select: { id: true },
  });
  return Response.json({ id }, { status: 201 });
}
