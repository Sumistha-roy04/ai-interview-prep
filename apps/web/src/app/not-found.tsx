import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { Page } from "@/components/ui/page";

export const metadata: Metadata = { title: "Page not found · Interview Room" };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <Page className="max-w-4xl justify-center">
        <div className="flex flex-col items-start gap-4">
          <h1 className="text-3xl font-semibold tracking-tight">There&apos;s nothing here</h1>
          <p className="max-w-[55ch] text-muted-foreground">
            The link may be mistyped, or what it pointed to was deleted or is no longer shared.
          </p>
          <Link href="/" className={buttonVariants()}>
            Go to the home page
          </Link>
        </div>
      </Page>
    </>
  );
}
