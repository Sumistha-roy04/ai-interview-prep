import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-redirect";

/** OAuth / magic-link landing route: exchanges the code for a session cookie. */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  const fail = (reason: string) => {
    console.error("[auth/callback] sign-in failed:", reason);
    const url = new URL("/login", origin);
    url.searchParams.set("error", "auth");
    url.searchParams.set("reason", reason.slice(0, 200));
    return NextResponse.redirect(url);
  };

  // Supabase sends the user back with error params instead of a code when the provider or redirect URL is misconfigured.
  const providerError = searchParams.get("error_description") ?? searchParams.get("error");
  if (providerError) return fail(providerError);

  const supabase = await createClient();
  if (!supabase) return fail("Supabase is not configured on the server (NEXT_PUBLIC_SUPABASE_URL / key missing).");
  if (!code) return fail("No sign-in code in the callback URL.");

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return fail(error.message);
  return NextResponse.redirect(`${origin}${next}`);
}
