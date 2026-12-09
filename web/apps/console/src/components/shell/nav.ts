import { History, Inbox, Repeat, Target } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { routes } from "@/config/routes";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  onPhone: string;
  waiting?: boolean;
};

const LOOP_PREFIX = routes.loop("");

export const navItems: NavItem[] = [
  { label: "Inbox", href: routes.inbox, icon: Inbox, onPhone: "", waiting: true },
  { label: "Loops", href: routes.home, icon: Repeat, onPhone: "Loops open on a larger screen" },
  { label: "Metrics", href: routes.metrics, icon: Target, onPhone: "Metrics open on a larger screen" },
  { label: "Changes", href: routes.changes, icon: History, onPhone: "Changes open on a larger screen" },
];

export function largerScreenTitle(pathname: string | null): string {
  const item = navItems.find((nav) => isNavActive(pathname, nav.href));
  return item?.onPhone || "This page opens on a larger screen";
}

export function isNavActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  if (href === routes.home) {
    return pathname === href || pathname.startsWith(LOOP_PREFIX);
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

// the inbox, a change and a loop link work on a phone; everything else asks
// for a larger screen ("Desktop first")
export function phoneAllowed(pathname: string | null): boolean {
  if (!pathname) return false;
  const { inbox, changes } = routes;
  if (pathname === inbox || pathname.startsWith(`${inbox}/`)) return true;
  if (pathname.startsWith(`${changes}/`)) return true;
  return pathname !== routes.newLoop && pathname.startsWith(LOOP_PREFIX);
}
