import { getDb } from "@/lib/db";
import { isUuid, savingEnabled } from "@/lib/interview/persistence";
import { evaluationResponse } from "@/lib/report/evaluate";
import { getOrCreateReport } from "@/lib/report/store";
import { createClient } from "@/lib/supabase/server";
import { checkWriteAccess } from "../auth";

export const maxDuration = 180;

/**
 * Scores a finished interview from its saved transcript, or returns the report it already has.
 * Allowed for the browser that ran the interview (session token) and for its signed-in owner.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/interviews/[id]/report">) {
  const { id } = await ctx.params;
  const denied = checkWriteAccess(id, request);
  if (denied && !(await isOwner(id))) return denied;
  const result = await getOrCreateReport(id);
  if (!result) return Response.json({ error: "interview not finished" }, { status: 409 });
  return evaluationResponse(result);
}

async function isOwner(id: string): Promise<boolean> {
  if (!savingEnabled() || !isUuid(id)) return false;
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user) return false;
  return (await getDb().interviewSession.count({ where: { id, userId: user.id } })) === 1;
}
