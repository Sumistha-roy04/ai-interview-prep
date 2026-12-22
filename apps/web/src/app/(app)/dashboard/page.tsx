import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ChartLine } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Page, PageHeader, Skeleton } from "@/components/ui/page";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Dashboard · Interview Room" };

async function Overview() {
  // Per-request: the Supabase client reads the clock (token expiry), which can't run while prerendering.
  await connection();
  const supabase = await createClient();
  if (supabase) {
    const { data } = await supabase.auth.getUser();
    if (!data.user) redirect("/login?next=/dashboard");
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Interviews and reports</CardTitle>
      </CardHeader>
      <CardContent>
        <EmptyState
          icon={<ChartLine />}
          title="No interviews yet"
          action={
            <Link href="/interview/room" className={buttonVariants()}>
              Start an interview
            </Link>
          }
        >
          {supabase
            ? "Finish your first interview and your scores will show up here."
            : "Sign-in isn't set up yet, so interviews can't be linked to an account."}
        </EmptyState>
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  return (
    <Page>
      <PageHeader title="Dashboard" />
      <Suspense fallback={<Skeleton className="h-52" />}>
        <Overview />
      </Suspense>
    </Page>
  );
}
