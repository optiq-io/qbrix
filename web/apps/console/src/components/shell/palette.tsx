"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Command } from "cmdk";
import {
  Archive,
  ArrowRight,
  Check,
  FileText,
  Gauge,
  History,
  Inbox,
  Layers,
  Link2,
  LogOut,
  MessageSquarePlus,
  Pause,
  Pin,
  PinOff,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Rocket,
  RotateCcw,
  Route,
  Search,
  Settings,
  Target,
  Trash2,
  UserCog,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useToast } from "@qbrix/ui/components/toast";
import { cn } from "@qbrix/ui/lib/utils";
import { OverlayPortal, PANEL, SCRIM, useOverlay } from "@qbrix/ui/components/overlay";
import { StateDot, type State } from "@qbrix/ui/components/state";
import { routes } from "@/config/routes";
import { loops as loopsApi } from "@/lib/api/loops";
import { metrics as metricsApi } from "@/lib/api/metrics";
import { queryKeys } from "@/lib/api/query-keys";
import type { Loop } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/context";
import { filterParams, NO_FILTERS } from "@/lib/change/filter";
import { loopActions, stepHref, type LoopTab, type StagedAction } from "@/lib/loop/action";
import { LOOP_STATE, stateLine } from "@/lib/loop/status";
import { metricFacts, scopeFromPath, search } from "@/lib/palette";
import { settingsHref, visibleSections, workspaceSettingsHome, yourSettingsHome } from "@/components/settings/section";
import { useOpenRequest } from "./command";
import { navItems, type NavItem } from "./nav";
import { usePin } from "./pinned";

type Entry = {
  id: string;
  label: string;
  icon?: LucideIcon;
  dot?: State | null;
  mono?: boolean;
  meta?: string;
  /** shown while the row is selected */
  hint?: string;
  /** a shortcut, always shown */
  keys?: string;
  /** a loop row: → steps inside it */
  loop?: { key: string; name: string };
  run: () => void;
};

type Group = { heading: string; facts?: string; entries: Entry[] };

/** inside a loop: from its own page (`tab`), or stepped into from a search (`from`) */
type Scope = { key: string; name: string; tab: LoopTab | null; from: string | null };

const PLACE_ICON: Record<NavItem["glyph"], LucideIcon> = {
  inbox: Inbox,
  loops: Repeat,
  metrics: Target,
  changes: History,
};

const ACTION_ICON: Record<StagedAction, LucideIcon> = {
  launch: Rocket,
  delete: Trash2,
  resume: Play,
  pause: Pause,
  commit: Check,
  reopen: RotateCcw,
  start: RefreshCw,
  reset: RotateCcw,
  retire: Archive,
};

const TABS: { tab: LoopTab; label: string; icon: LucideIcon; href: (key: string) => string }[] = [
  { tab: "overview", label: "Overview", icon: Gauge, href: routes.loop },
  { tab: "brief", label: "Brief", icon: FileText, href: routes.loopBrief },
  { tab: "delivery", label: "Delivery", icon: Route, href: routes.loopDelivery },
  { tab: "cycles", label: "Cycles", icon: Layers, href: routes.loopCycles },
  { tab: "history", label: "History", icon: History, href: routes.loopHistory },
];

function changesHref(filter: { loop: string } | { metric: string }): string {
  return `${routes.changes}?${filterParams({ ...NO_FILTERS, ...filter })}`;
}

function loopDot(state: Loop["state"]): State | null {
  return LOOP_STATE[state].state ?? null;
}

export function Palette() {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const { user, logout } = useAuth();
  const canEdit = user?.role !== "viewer";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope | null>(null);
  const [selected, setSelected] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useOverlay(open, close, panelRef);

  const show = useCallback(() => {
    const page = pathname ? scopeFromPath(pathname) : null;
    setScope(page ? { key: page.key, name: page.key, tab: page.tab, from: null } : null);
    setQuery("");
    setOpen(true);
  }, [pathname]);
  useOpenRequest("palette", show);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        if (open) close();
        else show();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, close, show]);

  const loopList = useInfiniteQuery({
    queryKey: queryKeys.loops.list,
    queryFn: ({ pageParam }) => loopsApi.list(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled: open,
  });
  const metricList = useQuery({ queryKey: queryKeys.metrics.list, queryFn: metricsApi.list, enabled: open });
  const scoped = useQuery({
    queryKey: queryKeys.loops.detail(scope?.key ?? ""),
    queryFn: () => loopsApi.get(scope!.key),
    enabled: open && scope !== null,
  });
  const loop = scope && scoped.data?.key === scope.key ? scoped.data : undefined;
  const pin = usePin({
    kind: "loop",
    ref: loop?.id ?? "",
    name: loop?.name ?? "",
    key: loop?.key ?? "",
    state: loop?.state ?? null,
  });

  const go = useCallback((href: string) => () => router.push(href), [router]);
  const copyLink = useCallback(
    (key: string) => async () => {
      try {
        await navigator.clipboard.writeText(new URL(routes.loop(key), window.location.origin).toString());
        toast.success("Link copied");
      } catch {
        toast.error("Couldn't copy the link");
      }
    },
    [toast],
  );
  const stepInto = useCallback(
    (target: { key: string; name: string }) => {
      setScope({ key: target.key, name: target.name, tab: null, from: query });
      setQuery("");
    },
    [query],
  );
  const leaveScope = useCallback((next: string) => {
    setScope(null);
    setQuery(next);
  }, []);

  const groups = useMemo((): Group[] => {
    if (scope) {
      if (!loop) return [];
      const name = loop.name;
      const copy: Entry = { id: "copy-link", label: "Copy link", icon: Link2, run: copyLink(loop.key) };
      const doEntries: Entry[] = canEdit
        ? [
            ...loopActions(loop).map(({ action, label }) => ({
              id: `do:${action}`,
              label,
              icon: ACTION_ICON[action],
              hint: "↵ opens its step",
              run: go(stepHref(loop.key, action)),
            })),
            { id: "note", label: "Add a note", icon: MessageSquarePlus, run: go(stepHref(loop.key, "note")) },
            { id: "pin", label: pin.pinned ? "Unpin" : "Pin", icon: pin.pinned ? PinOff : Pin, run: pin.menuItem.onSelect },
            copy,
          ]
        : [];
      const changes: Entry = {
        id: "changes",
        label: `Changes to ${name}`,
        icon: History,
        run: go(changesHref({ loop: loop.key })),
      };
      const openEntries: Entry[] = [
        ...(scope.tab
          ? TABS.filter((entry) => entry.tab !== scope.tab).map((entry) => ({
              id: `tab:${entry.tab}`,
              label: entry.label,
              icon: entry.icon,
              run: go(entry.href(loop.key)),
            }))
          : [{ id: "open-loop", label: name, icon: ArrowRight, run: go(routes.loop(loop.key)) }]),
        changes,
        ...(canEdit ? [] : [copy]),
      ];
      const byLabel = (entry: Entry) => [entry.label];
      return [
        { heading: "Do", facts: stateLine(loop), entries: search(doEntries, query, byLabel) },
        { heading: "Open", entries: search(openEntries, query, byLabel) },
      ].filter((group) => group.entries.length > 0);
    }

    const places: Entry[] = [
      ...navItems.map((item) => ({ id: `go:${item.href}`, label: item.label, icon: PLACE_ICON[item.glyph], run: go(item.href) })),
      { id: "go:workspace-settings", label: "Workspace settings", icon: Settings, keys: "G W", run: go(workspaceSettingsHome) },
      { id: "go:your-settings", label: "Your settings", icon: UserCog, keys: "G Y", run: go(yourSettingsHome) },
    ];
    const doing: Entry[] = [
      { id: "new-loop", label: "New loop", icon: Plus, run: go(routes.newLoop) },
      {
        id: "sign-out",
        label: "Sign out",
        icon: LogOut,
        run: async () => {
          await logout();
          window.location.assign(routes.login);
        },
      },
    ];
    const byLabel = (entry: Entry) => [entry.label];
    if (!query.trim()) {
      return [
        { heading: "Go to", entries: places },
        { heading: "Do", entries: doing },
      ];
    }

    const loops = search(loopList.data?.pages.flatMap((page) => page.loops) ?? [], query, (item) => [item.name, item.key]);
    const metrics = search(metricList.data ?? [], query, (metric) => [metric.name]);
    const settings = (["you", "workspace"] as const).flatMap((settingsScope) =>
      search(visibleSections(settingsScope, user?.role), query, (section) => [section.label]).map((section) => ({
        id: `settings:${settingsScope}:${section.slug}`,
        label: section.label,
        icon: Settings,
        meta: settingsScope === "you" ? "You" : "Workspace",
        run: go(settingsHref(settingsScope, section.slug)),
      })),
    );
    return [
      {
        heading: "Loops",
        entries: loops.map((item) => ({
          id: `loop:${item.key}`,
          label: item.name,
          dot: loopDot(item.state),
          meta: stateLine(item),
          hint: canEdit ? "↵ open  → do" : "↵ open",
          loop: { key: item.key, name: item.name },
          run: go(routes.loop(item.key)),
        })),
      },
      {
        heading: "Metrics",
        entries: metrics.map((metric) => ({
          id: `metric:${metric.name}`,
          label: metric.name,
          icon: Target,
          mono: true,
          meta: metricFacts(metric),
          run: go(routes.metric(metric.name)),
        })),
      },
      {
        heading: "Changes",
        entries: [
          ...loops.map((item) => ({
            id: `changes:loop:${item.key}`,
            label: `Changes to ${item.name}`,
            icon: History,
            run: go(changesHref({ loop: item.key })),
          })),
          ...metrics.map((metric) => ({
            id: `changes:metric:${metric.name}`,
            label: `Changes to ${metric.name}`,
            icon: History,
            run: go(changesHref({ metric: metric.name })),
          })),
        ],
      },
      { heading: "Settings", entries: settings },
      { heading: "Go to", entries: search(places, query, byLabel) },
      { heading: "Do", entries: search(doing, query, byLabel) },
    ].filter((group) => group.entries.length > 0);
  }, [scope, loop, canEdit, query, pin, go, copyLink, logout, loopList.data, metricList.data, user?.role]);

  const entries = useMemo(() => groups.flatMap((group) => group.entries), [groups]);
  const nothingInLoop = scope !== null && loop !== undefined && entries.length === 0;
  const firstId = nothingInLoop ? "search-everything" : (entries[0]?.id ?? "");
  useEffect(() => setSelected(firstId), [firstId, query, scope?.key]);
  const selectedEntry = entries.find((entry) => entry.id === selected);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    if (e.key === "Backspace" && scope && input.value === "") {
      e.preventDefault();
      leaveScope(scope.from ?? "");
    } else if (e.key === "ArrowRight" && selectedEntry?.loop && input.selectionStart === input.value.length) {
      e.preventDefault();
      stepInto(selectedEntry.loop);
    }
  };

  const back = scope?.from ? `back to "${scope.from}"` : "search everything";
  const placeholder = scope ? `${canEdit ? "Do" : "Open"} something, or ⌫ ${scope.from ? back : "to search everything"}` : "Search or do";
  const hints: string[] = nothingInLoop
    ? ["↵ search everything", "esc close"]
    : scope
      ? ["↑↓ move", canEdit ? "↵ do" : "↵ open", `⌫ ${back}`, "esc close"]
      : ["↑↓ move", "↵ open", ...(canEdit && selectedEntry?.loop ? ["→ do"] : []), "esc close"];

  return (
    <OverlayPortal>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[14vh]">
          <div className={cn("absolute inset-0", SCRIM)} onClick={close} aria-hidden />
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Search or do"
            className={cn(PANEL, "relative w-[640px] max-w-full overflow-hidden shadow-[0_16px_48px_#0000002e]")}
          >
            <Command label="Search or do" shouldFilter={false} loop value={selected} onValueChange={setSelected}>
              <div className="flex items-center gap-2 border-b border-n-line-2 px-4">
                <Search size={15} className="shrink-0 text-n-text-3" />
                {scope && (
                  <span className="flex shrink-0 items-center gap-1.5 rounded-n-chip bg-n-fill-2 py-0.5 pl-2 pr-1 n-meta text-n-text-1">
                    {loop && loopDot(loop.state) && <StateDot state={loopDot(loop.state)!} />}
                    {loop?.name ?? scope.name}
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label="Search everything"
                      onClick={() => leaveScope(scope.from ?? "")}
                      className="rounded-n-chip p-0.5 text-n-text-3 hover:text-n-text-1"
                    >
                      <X size={12} />
                    </button>
                  </span>
                )}
                <Command.Input
                  autoFocus
                  value={query}
                  onValueChange={setQuery}
                  onKeyDown={onKeyDown}
                  placeholder={placeholder}
                  className="h-11 min-w-0 flex-1 bg-transparent n-body text-n-text-1 outline-none placeholder:text-n-text-3"
                />
                <span className="shrink-0 rounded-n-chip border border-n-line px-1.5 n-mono text-[11px] text-n-text-3">esc</span>
              </div>
              <Command.List className="max-h-[420px] overflow-y-auto p-1.5">
                {nothingInLoop && loop ? (
                  <>
                    <div className="px-2.5 pt-2 pb-1 n-label text-n-text-3">{loop.name}</div>
                    <p className="px-2.5 py-1.5 n-body text-n-text-2">Nothing in {loop.name} matches.</p>
                    <Command.Group heading="Everywhere" className={GROUP}>
                      <Command.Item value="search-everything" onSelect={() => leaveScope(query)} className={ITEM}>
                        <Search size={15} className="shrink-0 text-n-text-2" />
                        <span className="flex-1">Search everything for &ldquo;{query}&rdquo;</span>
                      </Command.Item>
                    </Command.Group>
                  </>
                ) : (
                  <Command.Empty className="px-2.5 py-3 n-body text-n-text-3">
                    {scope && !loop ? (scoped.isError ? "Couldn't load this loop." : "Loading…") : "Nothing matches."}
                  </Command.Empty>
                )}
                {groups.map((group) => (
                  <Command.Group
                    key={group.heading}
                    heading={
                      <span className="flex gap-2">
                        {group.heading}
                        {group.facts && <span className="font-normal">{group.facts}</span>}
                      </span>
                    }
                    className={GROUP}
                  >
                    {group.entries.map((entry) => (
                      <Command.Item
                        key={entry.id}
                        value={entry.id}
                        onSelect={() => {
                          close();
                          entry.run();
                        }}
                        className={cn(ITEM, "group")}
                      >
                        {entry.icon ? (
                          <entry.icon size={15} className="shrink-0 text-n-text-2" />
                        ) : (
                          <span className="flex w-[15px] shrink-0 justify-center">
                            {entry.dot && <StateDot state={entry.dot} />}
                          </span>
                        )}
                        <span className={cn("truncate", entry.mono && "n-mono")}>{entry.label}</span>
                        {entry.meta && <span className="truncate n-meta text-n-text-3">{entry.meta}</span>}
                        {(entry.keys ?? entry.hint) && (
                          <span
                            className={cn(
                              "ml-auto shrink-0 whitespace-pre n-mono text-[11px] text-n-text-3",
                              !entry.keys && "invisible group-aria-selected:visible",
                            )}
                          >
                            {entry.keys ?? entry.hint}
                          </span>
                        )}
                      </Command.Item>
                    ))}
                  </Command.Group>
                ))}
              </Command.List>
              <div className="flex gap-4 border-t border-n-line-2 bg-n-fill-1 px-4 py-2 n-mono text-[11px] text-n-text-3">
                {hints.map((hint) => (
                  <span key={hint}>{hint}</span>
                ))}
              </div>
            </Command>
          </div>
        </div>
      )}
    </OverlayPortal>
  );
}

const GROUP =
  "[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:n-label [&_[cmdk-group-heading]]:text-n-text-3";

const ITEM =
  "flex cursor-pointer items-center gap-2.5 rounded-n-chip px-2.5 py-1.5 n-body text-n-text-1 aria-selected:bg-n-fill-2";
