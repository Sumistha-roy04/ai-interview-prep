import Link from "next/link";
import { AccountLinks } from "@/components/account-links";
import { LogoMark } from "@/components/shell/logo";
import { ThemeToggle } from "@/components/theme-toggle";

const link =
  "inline-flex h-10 items-center rounded-md px-3 text-sm whitespace-nowrap font-medium text-sidebar-foreground outline-none transition-colors hover:bg-sidebar-accent focus-visible:ring-[3px] focus-visible:ring-primary/60";

/** Top bar for the pages outside the app: home, sign-in, privacy and shared cards. */
export function SiteHeader() {
  return (
    <header className="relative z-20 bg-sidebar text-sidebar-foreground">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-primary/60">
          <LogoMark />
          <span className="font-display text-lg font-semibold tracking-tight whitespace-nowrap">Interview Room</span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1">
          <ThemeToggle className="hover:bg-sidebar-accent" />
          <AccountLinks className={link} />
        </nav>
      </div>
    </header>
  );
}
