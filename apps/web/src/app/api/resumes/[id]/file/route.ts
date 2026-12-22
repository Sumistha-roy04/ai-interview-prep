import { getDb } from "@/lib/db";
import { MIME } from "@/lib/resume/extract";
import { requireResume } from "@/lib/resume/store";

/** The original file, for its owner only: PDFs open in the preview, Word files download. */
export async function GET(_request: Request, ctx: RouteContext<"/api/resumes/[id]/file">) {
  const resume = await requireResume((await ctx.params).id);
  if (resume instanceof Response) return resume;
  const file = await getDb().resumeFile.findUnique({ where: { resumeId: resume.id } });
  if (!file) return Response.json({ error: "Resume not found." }, { status: 404 });
  const disposition = file.mimeType === MIME.pdf ? "inline" : "attachment";
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(resume.fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
    },
  });
}
