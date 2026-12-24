import { pdfName, renderResumePdf } from "@/lib/builder/pdf";
import { requireDraft } from "@/lib/builder/store";
import { overLimit, tooMany } from "@/lib/limits/limit";
import { saveResume } from "@/lib/resume/save";

/** Puts the finished PDF among the uploaded resumes, so it can be interviewed on, scored and matched with jobs. */
export async function POST(_request: Request, ctx: RouteContext<"/api/resume-drafts/[id]/publish">) {
  const row = await requireDraft((await ctx.params).id);
  if (row instanceof Response) return row;
  const wait = await overLimit("upload", { userId: row.userId });
  if (wait) return tooMany(wait);
  const id = await saveResume(row.owner, pdfName(row.draft), await renderResumePdf(row.draft));
  return id instanceof Response ? id : Response.json({ id }, { status: 201 });
}
