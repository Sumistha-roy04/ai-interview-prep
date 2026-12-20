import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Dashboard · Interview Room" };

async function signOut() {
  "use server";
  const supabase = await createClient();
  await supabase?.auth.signOut();
  redirect("/");
}

async function Greeting() {
  // Per-request: the Supabase client reads the clock (token expiry), which can't run while prerendering.
  await connection();
  const supabase = await createClient();
  if (!supabase) {
    return <CardDescription>Supabase isn&apos;t configured yet, so there&apos;s no account to show.</CardDescription>;
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/dashboard");
  return (
    <div className="flex items-center justify-between gap-4">
      <CardDescription>Signed in as {user.email}</CardDescription>
      <form action={signOut}>
        <Button variant="outline" size="sm" type="submit">Sign out</Button>
      </form>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <Card>
          <CardHeader>
            <CardTitle>Your account</CardTitle>
            <Suspense fallback={<CardDescription>Loading…</CardDescription>}>
              <Greeting />
            </Suspense>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Interviews and reports</CardTitle>
            <CardDescription>Score trends and weak topics show up here after your first interview (week 6).</CardDescription>
          </CardHeader>
        </Card>
      </main>
    </>
  );
}
