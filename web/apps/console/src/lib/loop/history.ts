import type { RailEntry } from "@qbrix/ui/components/time-rail";
import type { HistoryEntry, LoopCycleDetail } from "@/lib/api/types";
import { WHO_WORDS, type ChangeWho } from "../change/filter";
import { cycleOf } from "./cycle";
import { toRailEntry } from "./event";
import { isMention, toMentionRailEntry } from "./mention";

export type HistoryShow = "all" | "changes" | "notes" | "github";

export type HistoryFilters = { show: HistoryShow; who: ChangeWho | null };

export const NO_HISTORY_FILTERS: HistoryFilters = { show: "all", who: null };

function isShow(value: string | null): value is HistoryShow {
  return value === "all" || value === "changes" || value === "notes" || value === "github";
}

function isWho(value: string | null): value is ChangeWho {
  return value === "member" || value === "connection" || value === "qbrix";
}

/** GitHub entries have no qbrix actor, so who never narrows them */
export function parseHistoryFilters(params: Pick<URLSearchParams, "get">): HistoryFilters {
  const show = params.get("show");
  const who = params.get("who");
  if (show === "github") return { show, who: null };
  return { show: isShow(show) ? show : "all", who: isWho(who) ? who : null };
}

/** choosing GitHub keeps who at everyone; choosing a who leaves GitHub for all */
export function choose(filters: HistoryFilters, next: Partial<HistoryFilters>): HistoryFilters {
  const chosen = { ...filters, ...next };
  if (next.show === "github") return { show: "github", who: null };
  if (next.who && chosen.show === "github") return { show: "all", who: next.who };
  return chosen;
}

export function historyParams({ show, who }: HistoryFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (show !== "all") params.set("show", show);
  if (who) params.set("who", who);
  return params;
}

export type HistoryOpen = { type: HistoryEntry["type"]; id: string };

/** the tab's address: its filters, and the change or mention open in the panel */
export function historyAddress(pathname: string, filters: HistoryFilters, open: HistoryOpen | null): string {
  const params = historyParams(filters);
  if (open) params.set(open.type === "mention" ? "mention" : "change", open.id);
  return params.size > 0 ? `${pathname}?${params}` : pathname;
}

export function addressedEntry(params: Pick<URLSearchParams, "get">): HistoryOpen | null {
  const change = params.get("change");
  if (change) return { type: "change", id: change };
  const mention = params.get("mention");
  return mention ? { type: "mention", id: mention } : null;
}

export function noneMatch({ show, who }: HistoryFilters): string {
  if (show === "github") return "No pull requests or commits mention this loop yet.";
  const what = show === "notes" ? "notes" : "changes";
  return who ? `No ${what} by ${WHO_WORDS[who]}.` : `No ${what} yet.`;
}

/** whether a note just written by a person belongs on the page these filters show */
export function showsNotesByPeople({ show, who }: HistoryFilters): boolean {
  return (show === "all" || show === "notes") && (who === null || who === "member");
}

export type HistorySection = { cycle: LoopCycleDetail | null; entries: HistoryEntry[] };

/** newest-first entries in runs under the cycle each belongs to; those before launch have none */
export function historySections(entries: HistoryEntry[], cycles: LoopCycleDetail[]): HistorySection[] {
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
    const start = live ? -Infinity : Infinity;
    for (const entry of section.entries) {
      const mark = isMention(entry) ? toMentionRailEntry(entry, start, now) : toRailEntry(entry, start, now);
      rail.push({ ...mark, cycle: cycle?.number });
    }
  });
  return rail;
}
