import type { Metadata, Viewport } from "next";
import { Funnel_Display, Funnel_Sans, Noto_Sans_Devanagari } from "next/font/google";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const heading = Funnel_Display({ variable: "--font-heading", subsets: ["latin"] });
const body = Funnel_Sans({ variable: "--font-body", subsets: ["latin"] });
// Only downloaded on pages that show Hindi.
const hindi = Noto_Sans_Devanagari({ variable: "--font-hindi", subsets: ["devanagari"], preload: false });

export const metadata: Metadata = {
  // Preview images need full addresses. Vercel fills in its own when SITE_URL is not set.
  ...(process.env.SITE_URL ? { metadataBase: new URL(process.env.SITE_URL) } : {}),
  title: "Interview Room · AI mock interviews",
  description:
    "Practice company-style interviews out loud with a lip-synced 3D interviewer who listens, follows up and cuts in.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f0f5f4" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1b1e" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme class is set before first paint, so the server markup can differ from the browser's.
    <html lang="en" suppressHydrationWarning className={`${heading.variable} ${body.variable} ${hindi.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
