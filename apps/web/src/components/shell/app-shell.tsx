"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, PanelLeft, X } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";
import { LogoMark } from "./logo";
import { NAV } from "./nav";

const row =
  "flex h-10 items-center gap-3 rounded-md px-2.5 text-sm font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-primary/60 [&_svg]:size-5 [&_svg]:shrink-0";
const quiet = "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground";

function NavLinks({ path, onNavigate }: { path: string; onNavigate?: () => void }) {
  return NAV.map(({ href, label, icon: Icon }) => {
    const current = path === href || path.startsWith(`${href}/`);
    return (
      <Link
        key={href}
        href={href}
        title={label}
        onClick={onNavigate}
        aria-current={current ? "page" : undefined}
        className={cn(row, current ? "bg-sidebar-accent text-sidebar-foreground [&_svg]:text-primary" : quiet)}
      >
        <Icon aria-hidden />
        <span className="group-data-[rail=true]/shell:sr-only">{label}</span>
      </Link>
    );
  });
}

/** Kept apart so that only the links wait for the address on pages whose URL isn't known ahead of time. */
function CurrentNavLinks({ onNavigate }: { onNavigate?: () => void }) {
  return <NavLinks path={usePathname()} onNavigate={onNavigate} />;
}

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      <Suspense fallback={<NavLinks path="" onNavigate={onNavigate} />}>
        <CurrentNavLinks onNavigate={onNavigate} />
      </Suspense>
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-primary/60">
      <LogoMark />
      <span className="font-display text-lg font-semibold tracking-tight whitespace-nowrap group-data-[rail=true]/shell:sr-only">
        Interview Room
      </span>
    </Link>
  );
}

const RAIL_KEY = "sidebar-rail";

/** The app frame: a sidebar from tablet up (icons only on tablet, or when collapsed), a top bar with a drawer on phones. */
export function AppShell({ account, children }: { account: React.ReactNode; children: React.ReactNode }) {
  const [rail, setRail] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const wide = matchMedia("(min-width: 1280px)");
    const sync = () => {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(RAIL_KEY);
      } catch {}
      setRail(!wide.matches || saved === "1");
    };
    sync();
    wide.addEventListener("change", sync);
    return () => wide.removeEventListener("change", sync);
  }, []);

  const toggle = () => {
    const next = !rail;
    setRail(next);
    try {
      localStorage.setItem(RAIL_KEY, next ? "1" : "0");
    } catch {}
  };

  return (
    <div className="flex min-h-dvh flex-1 flex-col md:flex-row">
      <aside
        data-rail={rail}
        className="group/shell sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 overflow-hidden border-r border-sidebar-border bg-sidebar p-3 text-sidebar-foreground transition-[width] duration-200 data-[rail=true]:w-16 md:flex"
      >
        <div className="flex h-10 items-center px-1">
          <Brand />
        </div>
        <Nav />
        <div className="mt-auto flex flex-col gap-1">
          <ThemeToggle showLabel={!rail} className={cn(row, "w-full justify-start", quiet)} />
          <button type="button" onClick={toggle} aria-expanded={!rail} title={rail ? "Widen sidebar" : "Collapse sidebar"} className={cn(row, "w-full", quiet)}>
            <PanelLeft aria-hidden />
            <span className="whitespace-nowrap group-data-[rail=true]/shell:sr-only">{rail ? "Widen sidebar" : "Collapse sidebar"}</span>
          </button>
          <div className="mt-2 border-t border-sidebar-border pt-3">{account}</div>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-sidebar px-4 text-sidebar-foreground md:hidden">
        <Brand />
        <button type="button" aria-label="Open menu" onClick={() => drawer.current?.showModal()} className={cn(row, quiet)}>
          <Menu aria-hidden />
        </button>
      </header>
      <dialog
        ref={drawer}
        aria-label="Menu"
        onClick={(e) => e.target === e.currentTarget && drawer.current?.close()}
        className="m-0 ml-auto h-dvh max-h-none w-72 max-w-[85vw] bg-sidebar text-sidebar-foreground shadow-2xl backdrop:bg-black/50 open:animate-fade"
      >
        <div className="flex h-full flex-col gap-6 p-4">
          <div className="flex items-center justify-between">
            <Brand />
            <button type="button" aria-label="Close menu" onClick={() => drawer.current?.close()} className={cn(row, quiet)}>
              <X aria-hidden />
            </button>
          </div>
          <Nav onNavigate={() => drawer.current?.close()} />
          <div className="mt-auto flex flex-col gap-1">
            <ThemeToggle showLabel className={cn(row, "w-full justify-start", quiet)} />
            <div className="mt-2 border-t border-sidebar-border pt-3">{account}</div>
          </div>
        </div>
      </dialog>

      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
