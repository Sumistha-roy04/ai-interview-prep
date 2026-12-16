import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
        <Link href="/" className="font-semibold tracking-tight">
          Interview Room
        </Link>
        <nav className="flex items-center gap-2">
          <Link href="/interview/room" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            Try the interview room
          </Link>
          <Link href="/dashboard" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Dashboard
          </Link>
        </nav>
      </div>
    </header>
  );
}
