"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { NavIcon } from "@qbrix/ui/components/nav-icon";
import { cn } from "@qbrix/ui/lib/utils";
import { inbox } from "@/lib/api/inbox";
import { queryKeys } from "@/lib/api/query-keys";
import { routes } from "@/config/routes";
import { openPalette } from "./command";
import { isNavActive, navItems } from "./nav";
import { PinnedSection } from "./pinned";
import { SetUpCard } from "./set-up-card";
import { WorkspaceMenu } from "./workspace-menu";
import { YourMenu } from "./your-menu";

const COUNT_POLL_MS = 30_000;

export function Sidebar() {
  const pathname = usePathname();
  const count = useQuery({
    queryKey: queryKeys.inbox.count,
    queryFn: () => inbox.count(),
    staleTime: 0,
    refetchInterval: COUNT_POLL_MS,
  });
  const waiting = count.data?.waiting ?? 0;

  return (
    <aside className="fixed inset-y-0 left-0 hidden w-[232px] flex-col gap-0.5 border-r border-n-line-2 bg-n-bg px-2 py-3 lg:flex">
      <WorkspaceMenu />

      <span className="h-3 shrink-0" />
      <SearchField />
      <span className="h-3.5 shrink-0" />

      <nav className="flex flex-col gap-0.5">
        {navItems.map((item) => {
          const active = isNavActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-n-control px-2 py-1 n-body text-n-text-2 hover:bg-n-fill-1",
                active && "bg-n-fill-2 font-medium text-n-text-1 hover:bg-n-fill-2",
              )}
            >
              <NavIcon glyph={item.glyph} selected={active} className="shrink-0" />
              {item.label}
              {item.waiting && waiting > 0 && (
                <span aria-label={`${waiting} waiting on you`} className="n-label ml-auto font-normal tabular-nums text-n-new-fg">
                  {waiting}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <span className="h-[18px] shrink-0" />
      <PinnedSection />

      <span className="flex-1" />
      {pathname === routes.home && <SetUpCard />}
      <YourMenu />
    </aside>
  );
}

function SearchField() {
  return (
    <button
      type="button"
      onClick={openPalette}
      className="flex items-center gap-2 rounded-n-control border border-n-line px-2 py-1.5 text-left text-n-text-3"
    >
      <NavIcon glyph="search" className="shrink-0 text-n-text-2" />
      <span className="flex-1 n-body">Search or do</span>
      <span className="n-label font-normal">⌘K</span>
    </button>
  );
}
