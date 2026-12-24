import { CalendarCheck, Crosshair, FileText, LayoutDashboard, Mic, Users, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };

/** The sidebar, top to bottom. Add a page here once its route exists. */
export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/plan", label: "Study plan", icon: CalendarCheck },
  { href: "/interview/room", label: "Mock interview", icon: Mic },
  { href: "/peer", label: "Peer interview", icon: Users },
  { href: "/resume", label: "Resume", icon: FileText },
  { href: "/jobs", label: "Job match", icon: Crosshair },
];
