import { getDb } from "@/lib/db";
import { isUuid, savingEnabled } from "@/lib/interview/persistence";
import { MAX_FORM_BYTES, readJson } from "@/lib/read-json";
import { cleanShareName } from "@/lib/share/card";
import { startSharing, stopSharing } from "@/lib/share/store";
import { createClient } from "@/lib/supabase/server";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** The caller's own interview id. Anyone else's looks like it doesn't exist. */
async function requireOwn(id: string): Promise<string | Response> {
  const supabase = savingEnabled() ? await createClient() : null;
  if (!supabase) return fail("Sharing isn't set up.", 503);
  const { data } = await supabase.auth.getUser();
  if (!data.user) return fail("Sign in first.", 401);
  const session = isUuid(id)
    ? await getDb().interviewSession.findFirst({ where: { id, userId: data.user.id }, select: { id: true } })
    : null;
  return session?.id ?? fail("Interview not found.", 404);
}

export async function PUT(request: Request, ctx: RouteContext<"/api/interviews/[id]/share">) {
  const id = await requireOwn((await ctx.params).id);
  if (id instanceof Response) return id;
  const body = ((await readJson(request, MAX_FORM_BYTES)) ?? {}) as { name?: unknown; strengths?: unknown };
  const state = await startSharing(id, cleanShareName(body.name), body.strengths === true);
  return state ? Response.json(state) : fail("This interview has no analysis to share yet.", 409);
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/interviews/[id]/share">) {
  const id = await requireOwn((await ctx.params).id);
  if (id instanceof Response) return id;
  await stopSharing(id);
  return new Response(null, { status: 204 });
}
