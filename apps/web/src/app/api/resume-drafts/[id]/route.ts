import type { Prisma } from "@/generated/prisma/client";
import { MAX_DRAFT_BYTES, parseDraft } from "@/lib/builder/draft";
import { requireDraft } from "@/lib/builder/store";
import { getDb } from "@/lib/db";

/** Saves the whole draft; the builder sends it a moment after each change. */
export async function PUT(request: Request, ctx: RouteContext<"/api/resume-drafts/[id]">) {
  const row = await requireDraft((await ctx.params).id);
  if (row instanceof Response) return row;
  const raw = await request.text();
  if (raw.length > MAX_DRAFT_BYTES) return Response.json({ error: "This resume is too long to save." }, { status: 413 });
  let body: { title?: unknown; content?: unknown } | null;
  try {
    body = JSON.parse(raw);
  } catch {
    body = null;
  }
  if (!body || typeof body.content !== "object" || !body.content) return Response.json({ error: "Nothing to save." }, { status: 400 });
  const title = typeof body.title === "string" ? body.title.replace(/\p{Cc}/gu, "").trim().slice(0, 80) : "";
  await getDb().resumeDraft.updateMany({
    where: { id: row.id, userId: row.userId },
    data: { title: title || "Untitled resume", content: parseDraft(body.content) as unknown as Prisma.InputJsonValue },
  });
  return Response.json({ ok: true });
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/resume-drafts/[id]">) {
  const row = await requireDraft((await ctx.params).id);
  if (row instanceof Response) return row;
  await getDb().resumeDraft.deleteMany({ where: { id: row.id, userId: row.userId } });
  return new Response(null, { status: 204 });
}
