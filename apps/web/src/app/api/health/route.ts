import { supabaseConfig } from "@/lib/env";

export function GET() {
  return Response.json({ status: "ok", supabase: supabaseConfig ? "configured" : "not_configured" });
}
