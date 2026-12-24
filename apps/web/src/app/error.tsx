"use client";

import { ErrorNotice } from "@/components/error-notice";
import { SiteHeader } from "@/components/site-header";
import { Page } from "@/components/ui/page";

export default function RootError(props: { error: unknown; retry: () => void }) {
  return (
    <>
      <SiteHeader />
      <Page className="max-w-4xl justify-center">
        <ErrorNotice {...props} />
      </Page>
    </>
  );
}
