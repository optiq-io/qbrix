import type { RailEntry } from "@qbrix/ui/next/time-rail";
import type { ChangeEntry, LoopCycleDetail } from "@/lib/api/types";
import { WHO_WORDS, type ChangeWho } from "../change/filter";
import { cycleOf } from "./cycle";
import { toRailEntry } from "./event";

export type HistoryShow = "all" | "changes" | "notes";

export type HistoryFilters = { show: HistoryShow; who: ChangeWho | null };

export const NO_HISTORY_FILTERS: HistoryFilters = { show: "all", who: null };

function isShow(value: string | null): value is HistoryShow {
  return value === "all" || value === "changes" || value === "notes";
}

function isWho(value: string | null): value is ChangeWho {
  return value === "member" || value === "connection" || value === "qbrix";
}

export function parseHistoryFilters(params: Pick<URLSearchParams, "get">): HistoryFilters {
  const show = params.get("show");
  const who = params.get("who");
  return { show: isShow(show) ? show : "all", who: isWho(who) ? who : null };
}

export function historyParams({ show, who }: HistoryFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (show !== "all") params.set("show", show);
  if (who) params.set("who", who);
  return params;
}

/** the tab's address: its filters, and the change open in the panel */
export function historyAddress(pathname: string, filters: HistoryFilters, change: string | null): string {
  const params = historyParams(filters);
  if (change) params.set("change", change);
  return params.size > 0 ? `${pathname}?${params}` : pathname;
}

export function noneMatch({ show, who }: HistoryFilters): string {
  const what = show === "notes" ? "notes" : "changes";
  return who ? `No ${what} by ${WHO_WORDS[who]}.` : `No ${what} yet.`;
}

/** whether a note just written by a person belongs on the page these filters show */
export function showsNotesByPeople({ show, who }: HistoryFilters): boolean {
  return show !== "changes" && (who === null || who === "member");
}

export type HistorySection = { cycle: LoopCycleDetail | null; entries: ChangeEntry[] };

/** newest-first entries in runs under the cycle each belongs to; those before launch have none */
export function historySections(entries: ChangeEntry[], cycles: LoopCycleDetail[]): HistorySection[] {
  const sections: HistorySection[] = [];
  for (const entry of entries) {
    const cycle = cycleOf(cycles, entry) ?? null;
    const last = sections.at(-1);
    if (last && last.cycle?.id === cycle?.id) last.entries.push(entry);
    else sections.push({ cycle, entries: [entry] });
  }
  return sections;
}

export function sectionKey(section: HistorySection, at: number): string {
  return section.cycle ? `cycle-${section.cycle.id}-${at}` : `before-${at}`;
}

/** Now while a cycle runs, an anchor per cycle, and a tick per entry, ink through the running cycle */
export function historyRail(sections: HistorySection[], running: boolean, now: number): RailEntry[] {
  const rail: RailEntry[] = running ? [{ key: "now", kind: "now", at: "Now", state: "live" }] : [];
  sections.forEach((section, at) => {
    const { cycle } = section;
    const live = Boolean(cycle && !cycle.ended_at);
    if (cycle) {
      rail.push({
        key: sectionKey(section, at),
        kind: "cycle",
        at: `Cycle ${cycle.number}`,
        cycle: cycle.number,
        state: live ? "live" : "sealed",
      });
    }
    for (const entry of section.entries) {
      rail.push({ ...toRailEntry(entry, live ? -Infinity : Infinity, now), cycle: cycle?.number });
    }
  });
  return rail;
}
