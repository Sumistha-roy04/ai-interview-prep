import Link from "next/link";

/** Foot of the pages outside the app. */
export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted-foreground sm:px-6 lg:px-8">
        <p>Interview Room. Practice interviews with an AI interviewer, not linked to any company.</p>
        <Link href="/privacy" className="rounded-sm text-link underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60">
          Privacy
        </Link>
      </div>
    </footer>
  );
}
