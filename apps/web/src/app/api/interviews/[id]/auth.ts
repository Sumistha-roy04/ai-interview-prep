import { isUuid, savingEnabled, verifySessionToken } from "@/lib/interview/persistence";

/** Returns an error response, or null when the request may write to this session. */
export function checkWriteAccess(id: string, request: Request): Response | null {
  if (!savingEnabled()) return Response.json({ saving: false }, { status: 503 });
  if (!isUuid(id)) return Response.json({ error: "not found" }, { status: 404 });
  const token = request.headers.get("x-interview-token");
  if (!verifySessionToken(id, token, process.env.INTERVIEW_TOKEN_SECRET!)) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  return null;
}
