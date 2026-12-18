"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/safe-redirect";

export function LoginForm() {
  const params = useSearchParams();
  const next = safeNextPath(params.get("next"));
  const [email, setEmail] = useState("");
  const reason = params.get("reason");
  const [message, setMessage] = useState<string | null>(
    params.get("error") ? `Sign-in failed${reason ? `: ${reason}` : ""}. Try again.` : null,
  );
  const supabase = createClient();

  if (!supabase) {
    return (
      <p className="text-sm text-muted-foreground">
        Sign-in isn&apos;t configured yet. Add the Supabase URL and publishable key to <code>.env.local</code>{" "}
        (see the README).
      </p>
    );
  }

  // Built on click, not during render: this client component is also rendered on the server, where there is no window.
  const redirectTo = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  const oauth = async (provider: "google" | "github") => {
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: redirectTo() } });
    if (error) setMessage(error.message);
  };

  const magicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo() } });
    setMessage(error ? error.message : "Check your inbox for a sign-in link.");
  };

  return (
    <div className="flex flex-col gap-4">
      <Button variant="outline" onClick={() => oauth("google")}>Continue with Google</Button>
      <Button variant="outline" onClick={() => oauth("github")}>Continue with GitHub</Button>
      <div className="text-center text-xs text-muted-foreground">or</div>
      <form onSubmit={magicLink} className="flex flex-col gap-2">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="h-9 rounded-md border bg-background px-3 text-sm"
        />
        <Button type="submit">Email me a link</Button>
      </form>
      {message && <p className="text-sm text-muted-foreground">{message}</p>}
    </div>
  );
}
