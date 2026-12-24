"use client";

import { ErrorNotice } from "@/components/error-notice";
import "./globals.css";

/** Only when the root layout itself fails; it has to bring its own html and body. */
export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center p-6 font-sans">
        <title>Something went wrong · Interview Room</title>
        <ErrorNotice {...props} />
      </body>
    </html>
  );
}
