"use client";

import { ErrorNotice } from "@/components/error-notice";
import { Page } from "@/components/ui/page";

/** Inside the app frame, so the sidebar stays usable when one page fails. */
export default function AppError(props: { error: unknown; retry: () => void }) {
  return (
    <Page className="justify-center">
      <ErrorNotice {...props} />
    </Page>
  );
}
