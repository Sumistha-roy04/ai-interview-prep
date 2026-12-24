import { pdfName, renderResumePdf } from "@/lib/builder/pdf";
import { requireDraft } from "@/lib/builder/store";

/** The draft as a PDF, for the preview or (with ?download) to save. */
export async function GET(request: Request, ctx: RouteContext<"/api/resume-drafts/[id]/pdf">) {
  const row = await requireDraft((await ctx.params).id);
  if (row instanceof Response) return row;
  const name = pdfName(row.draft);
  const how = new URL(request.url).searchParams.has("download") ? "attachment" : "inline";
  return new Response(await renderResumePdf(row.draft), {
    headers: {
      "Content-Type": "application/pdf",
      // Older clients get plain letters; the rest get the real name.
      "Content-Disposition": `${how}; filename="${name.normalize("NFD").replace(/[^\x20-\x7e]/g, "").trim()}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
