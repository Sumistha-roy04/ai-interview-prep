import "server-only";
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { SLUG, type ShareCard, type ShareState } from "./card";

/** The public card behind a link, or null when there is none or its owner has stopped sharing. */
export async function loadCard(slug: string): Promise<ShareCard | null> {
  if (!SLUG.test(slug) || !process.env.DATABASE_URL) return null;
  const r = await getDb().report.findFirst({
    where: { shareSlug: slug, isPublic: true },
    select: {
      overallScore: true, accuracy: true, confidence: true, communication: true, relevance: true,
      strengths: true, shareName: true, shareStrengths: true,
      session: { select: { companyMode: true, roundType: true, persona: true, difficulty: true, createdAt: true } },
    },
  });
  if (!r) return null;
  const parts = [
    { label: "Accuracy", value: r.accuracy },
    { label: "Confidence", value: r.confidence },
    { label: "Communication", value: r.communication },
    { label: "Relevance", value: r.relevance },
  ];
  return {
    name: r.shareName,
    company: r.session.companyMode,
    round: r.session.roundType,
    persona: r.session.persona,
    difficulty: r.session.difficulty,
    date: r.session.createdAt,
    overall: r.overallScore,
    parts: parts.flatMap((p) => (p.value === null ? [] : [{ label: p.label, value: p.value }])),
    strengths: r.shareStrengths ? r.strengths : [],
  };
}

/** The owner's sharing choices. The caller has already checked whose interview it is. */
export async function shareState(sessionId: string): Promise<ShareState | null> {
  const r = await getDb().report.findUnique({
    where: { sessionId },
    select: { shareSlug: true, isPublic: true, shareName: true, shareStrengths: true },
  });
  return r && { path: r.isPublic && r.shareSlug ? `/share/${r.shareSlug}` : null, name: r.shareName ?? "", strengths: r.shareStrengths };
}

/** Makes the card public, or changes what a public one shows; the link stays the same while it's shared. */
export async function startSharing(sessionId: string, name: string | null, strengths: boolean): Promise<ShareState | null> {
  const db = getDb();
  await db.report.updateMany({ where: { sessionId, shareSlug: null }, data: { shareSlug: randomBytes(16).toString("base64url") } });
  await db.report.updateMany({ where: { sessionId }, data: { isPublic: true, shareName: name, shareStrengths: strengths } });
  return shareState(sessionId);
}

/** Ends the link for good: sharing again later makes a new one. */
export async function stopSharing(sessionId: string): Promise<void> {
  await getDb().report.updateMany({ where: { sessionId }, data: { isPublic: false, shareSlug: null } });
}
