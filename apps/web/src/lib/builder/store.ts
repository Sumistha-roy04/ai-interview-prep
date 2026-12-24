import "server-only";
import { getDb } from "@/lib/db";
import { isUuid } from "@/lib/interview/persistence";
import { lineKey, parseReview, type ResumeReviewView } from "@/lib/resume/review";
import { requireOwner } from "@/lib/resume/store";
import { parseDraft, type Draft } from "./draft";

/** Loads a draft only if it belongs to the caller. Someone else's looks the same as one that doesn't exist. */
export async function requireDraft(id: string) {
  const owner = await requireOwner();
  if (owner instanceof Response) return owner;
  const row = isUuid(id)
    ? await getDb().resumeDraft.findFirst({
        where: { id, userId: owner.id },
        select: { id: true, userId: true, title: true, content: true, resumeId: true, resume: { select: { fileName: true } } },
      })
    : null;
  if (!row) return Response.json({ error: "Resume not found." }, { status: 404 });
  return { ...row, owner, draft: parseDraft(row.content) };
}

/** The latest score for a resume. The caller has already checked who owns it. */
export async function loadReview(resumeId: string): Promise<ResumeReviewView | null> {
  const row = await getDb().resumeReview.findFirst({ where: { resumeId }, orderBy: { createdAt: "desc" } });
  return row ? parseReview(row) : null;
}

/** Suggested wording by the line it replaces, for the builder to offer beside that line. */
export async function loadRewrites(resumeId: string | null): Promise<Record<string, string>> {
  const review = resumeId ? await loadReview(resumeId) : null;
  return Object.fromEntries((review?.lines ?? []).filter((l) => l.rewrite).map((l) => [lineKey(l.text), l.rewrite]));
}

/** Puts the chosen rewrites into a new draft. */
export function applyRewrites(d: Draft, lines: { text: string; rewrite: string }[]): Draft {
  const better = new Map(lines.filter((l) => l.rewrite).map((l) => [lineKey(l.text), l.rewrite]));
  const swap = (points: string[]) => points.map((p) => better.get(lineKey(p)) ?? p);
  return {
    ...d,
    experience: d.experience.map((e) => ({ ...e, points: swap(e.points) })),
    projects: d.projects.map((e) => ({ ...e, points: swap(e.points) })),
    achievements: swap(d.achievements),
  };
}
