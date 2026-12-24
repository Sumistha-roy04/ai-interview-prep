"use client";

import { useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/safe-redirect";

const noopSubscribe = () => () => {};

export function LoginForm() {
  const params = useSearchParams();
  const next = safeNextPath(params.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [busy, setBusy] = useState(false);
  // False in the server HTML and until React hydrates: a click before then would just reload the page.
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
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

  // Email + password needs no email link, so it works in any browser and isn't hit by email rate limits.
  const passwordAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: redirectTo() },
      });
      setBusy(false);
      if (error) return setMessage(error.message);
      if (!data.session) {
        return setMessage("Account created. Supabase wants you to confirm your email first, then sign in here.");
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) return setMessage(error.message);
    }
    // Full reload so server components pick up the new session cookie.
    window.location.assign(next);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-semibold tracking-tight">{mode === "signup" ? "Create your account" : "Sign in"}</h1>
        <p className="text-muted-foreground">Keep your interviews and see how you improve.</p>
      </div>
      <form onSubmit={passwordAuth} className="flex flex-col gap-4">
        <Field label="Email">
          <Input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </Field>
        <Field label="Password" hint={mode === "signup" ? "At least 6 characters" : undefined}>
          <Input
            type="password"
            required
            minLength={6}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {message && (
          <p role="alert" className="rounded-md border border-warn/40 bg-warn/10 px-3 py-2.5 text-sm">
            {message}
          </p>
        )}
        <Button type="submit" size="lg" disabled={busy || !hydrated}>
          {busy || !hydrated ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}
        </Button>
      </form>
      <button
        type="button"
        onClick={() => {
          setMode(mode === "signup" ? "signin" : "signup");
          setMessage(null);
        }}
        className="w-fit self-center rounded-sm text-sm text-link underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60"
      >
        {mode === "signup" ? "Already have an account? Sign in" : "New here? Create an account"}
      </button>
      <div className="flex items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">or</div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="outline" onClick={() => oauth("google")}>Continue with Google</Button>
        <Button variant="outline" onClick={() => oauth("github")}>Continue with GitHub</Button>
      </div>
    </div>
  );
}
