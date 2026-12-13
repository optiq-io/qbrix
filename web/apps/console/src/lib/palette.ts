import type { Metric } from "@/lib/api/types";
import type { LoopTab } from "@/lib/loop/action";
import { windowLabel } from "./loop/fact";
import { metricTypeLabel } from "./metric/new-metric";

const TABS = new Set<LoopTab>(["brief", "delivery", "cycles", "history"]);

/** the loop whose page `pathname` is, and the tab it shows; null anywhere else */
export function scopeFromPath(pathname: string): { key: string; tab: LoopTab } | null {
  const [, root, key, tab, ...rest] = pathname.split("/");
  if (root !== "loops" || !key || key === "new" || rest.length > 0) return null;
  if (tab === undefined || tab === "") return { key: decodeURIComponent(key), tab: "overview" };
  return TABS.has(tab as LoopTab) ? { key: decodeURIComponent(key), tab: tab as LoopTab } : null;
}

/** how well `query` finds an entry by any of its fields: 2 when one starts with it, 1 when one contains it, 0 when none does */
export function matchRank(query: string, ...fields: string[]): number {
  const needle = query.trim().toLowerCase();
  if (!needle) return 1;
  let rank = 0;
  for (const field of fields) {
    const hay = field.toLowerCase();
    if (hay.startsWith(needle)) return 2;
    if (hay.includes(needle)) rank = 1;
  }
  return rank;
}

/** the entries `query` finds, those starting with it first, each group keeping its own order */
export function search<T>(entries: T[], query: string, fields: (entry: T) => string[]): T[] {
  return entries
    .map((entry, at) => ({ entry, at, rank: matchRank(query, ...fields(entry)) }))
    .filter((hit) => hit.rank > 0)
    .sort((a, b) => b.rank - a.rank || a.at - b.at)
    .map((hit) => hit.entry);
}

/** "Conversion · 24 hours · 2 loops" */
export function metricFacts(metric: Pick<Metric, "type" | "window_seconds" | "loops">): string {
  const used = metric.loops.length;
  return `${metricTypeLabel(metric.type)} · ${windowLabel(metric.window_seconds)} · ${used} ${used === 1 ? "loop" : "loops"}`;
}
