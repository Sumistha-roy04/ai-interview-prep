import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { LogIn, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/server";

async function signOut() {
  "use server";
  const supabase = await createClient();
  await supabase?.auth.signOut();
  redirect("/");
}

const row =
  "flex h-10 w-full items-center gap-3 rounded-md px-2.5 text-sm font-medium text-sidebar-muted outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-[3px] focus-visible:ring-primary/60 [&_svg]:size-5 [&_svg]:shrink-0";

/** Who is signed in, at the foot of the sidebar. Labels hide when the sidebar is narrow. */
export async function Account() {
  // Per-request: the Supabase client reads the clock (token expiry), which can't run while prerendering.
  await connection();
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user) {
    return (
      <Link href="/login?next=/dashboard" title="Sign in" className={row}>
        <LogIn aria-hidden />
        <span className="group-data-[rail=true]/shell:sr-only">Sign in</span>
      </Link>
    );
  }
  return (
    <div className="flex flex-col">
      <p className="truncate px-2.5 pb-1 text-xs text-sidebar-muted group-data-[rail=true]/shell:sr-only" title={user.email}>
        {user.email}
      </p>
      <form action={signOut}>
        <button type="submit" title="Sign out" className={row}>
          <LogOut aria-hidden />
          <span className="group-data-[rail=true]/shell:sr-only">Sign out</span>
        </button>
      </form>
    </div>
  );
}
