import { Suspense } from "react";
import { Account } from "@/components/shell/account";
import { AppShell } from "@/components/shell/app-shell";

/** Every page inside the product shares this frame. The home and sign-in pages sit outside it. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell
      account={
        <Suspense fallback={<div className="h-10" />}>
          <Account />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  );
}
