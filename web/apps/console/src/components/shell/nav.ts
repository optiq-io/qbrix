import type { NavGlyph } from "@qbrix/ui/components/nav-icon";
import { routes } from "@/config/routes";

export type NavItem = {
  label: string;
  href: string;
  glyph: Exclude<NavGlyph, "search">;
  onPhone: string;
  waiting?: boolean;
};

const LOOP_PREFIX = routes.loop("");

export const navItems: NavItem[] = [
  { label: "Inbox", href: routes.inbox, glyph: "inbox", onPhone: "", waiting: true },
  { label: "Loops", href: routes.home, glyph: "loops", onPhone: "Loops open on a larger screen" },
  { label: "Metrics", href: routes.metrics, glyph: "metrics", onPhone: "Metrics open on a larger screen" },
  { label: "Changes", href: routes.changes, glyph: "changes", onPhone: "Changes open on a larger screen" },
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
