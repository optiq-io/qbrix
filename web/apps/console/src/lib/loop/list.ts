import { format, isSameDay } from "date-fns";
import { actorName, type Actor } from "@qbrix/ui/components/entity";
import { bandShares, rankBands, type ShareBand } from "@qbrix/ui/components/share";
import { alertEvents, alertLine, isOpen } from "../alert/alert";
import type { Alert, ChangeEntry, LoopLatestChange, LoopListItem, LoopMilestone } from "@/lib/api/types";
import type { FactValue } from "@/lib/header/fact";
import type { LoopStatus } from "@/lib/header/status";
import type { HeaderEvent } from "@/lib/header/token";
import { isQbrixPause, milestoneToHeaderEvent, toHeaderEvent } from "./event";
import { rate } from "./fact";
import { pauseOf, type Pause } from "./pause";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const STATE_ORDER: Record<LoopListItem["state"], number> = { paused: 0, draft: 1, live: 2, committed: 3, retired: 4 };

function updatedMs(loop: LoopListItem): number {
  return loop.updated_at ? Date.parse(loop.updated_at) : 0;
}

/** what needs a person first: an open alert, a change waiting on you, then a pause, drafts and the rest */
export function orderLoops(loops: LoopListItem[], waiting: ReadonlySet<string> = new Set()): LoopListItem[] {
  const rank = (loop: LoopListItem) => {
    if (loop.alerts.length > 0) return -2;
    return waiting.has(loop.id) ? -1 : STATE_ORDER[loop.state];
  };
  return [...loops].sort((a, b) => rank(a) - rank(b) || updatedMs(b) - updatedMs(a) || a.key.localeCompare(b.key));
}

export function searchLoops(loops: LoopListItem[], query: string): LoopListItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return loops;
  return loops.filter((loop) => loop.name.toLowerCase().includes(needle) || loop.key.toLowerCase().includes(needle));
}

/** the list has no sealed counts, so a live loop warms up until it has a lift */
export function listStatus(loop: Pick<LoopListItem, "state" | "results">): LoopStatus {
  if (loop.state !== "live") return loop.state;
  return loop.results?.lift === null || loop.results?.lift === undefined ? "warming_up" : "live";
}

export type WorkspaceCounts = Record<"learning" | "warmingUp" | "paused" | "drafts", number>;

export function workspaceCounts(loops: LoopListItem[]): WorkspaceCounts {
  const counts: WorkspaceCounts = { learning: 0, warmingUp: 0, paused: 0, drafts: 0 };
  for (const loop of loops) {
    const status = listStatus(loop);
    if (status === "live" || status === "committed") counts.learning += 1;
    else if (status === "warming_up") counts.warmingUp += 1;
    else if (status === "paused") counts.paused += 1;
    else if (status === "draft") counts.drafts += 1;
  }
  return counts;
}

function pausedCaption(paused: number, byQbrix: number): string {
  if (paused === 0) return "none paused";
  const fallback = paused === 1 ? "serving its fallback" : "serving their fallback";
  if (byQbrix === paused) return `by qbrix, ${fallback}`;
  return byQbrix === 0 ? fallback : `${byQbrix} by qbrix, ${fallback}`;
}

/** loops warming up count as learning: the page says what is choosing on its own, not how far along */
export function workspaceFacts(counts: WorkspaceCounts, pausedByQbrix: number): Record<string, FactValue> {
  const learning = counts.learning + counts.warmingUp;
  return {
    learning: { value: String(learning), caption: learning === 0 ? "nothing live yet" : "choosing on their own" },
    paused: { value: String(counts.paused), caption: pausedCaption(counts.paused, pausedByQbrix) },
    drafts: { value: String(counts.drafts), caption: counts.drafts === 0 ? "none waiting to launch" : "waiting to launch" },
  };
}

export function workspaceCounters(loops: LoopListItem[], more: boolean): Record<string, string> {
  const perSecond = loops.reduce((sum, loop) => sum + (loop.results?.decisions_per_second ?? 0), 0);
  return { loops: `${loops.length}${more ? "+" : ""}`, rate: rate(perSecond) };
}

export type ShareSegment = {
  key: string;
  name: string;
  rank: ShareBand["rank"];
  share: number;
  members: { name: string; share: number }[];
};

export function shareSegments(loop: Pick<LoopListItem, "options" | "results">): ShareSegment[] | null {
  const shares = loop.results?.share;
  if (!shares) return null;
  const names = new Map(loop.options.map((option) => [option.key, option.name]));
  const options = shares.map(({ key }) => ({ key, name: names.get(key) ?? key }));
  const column = { at: 0, decisions: shares.map(({ share }) => share ?? 0) };
  const bands = rankBands(options, [column]);
  const split = bandShares(column, bands);
  if (!split) return null;
  return bands.map((band, at) => ({
    key: band.key,
    name: band.name,
    rank: band.rank,
    share: split[at],
    members:
      band.rank === 3
        ? band.members.map((index) => ({ name: options[index].name, share: column.decisions[index] }))
        : [],
  }));
}

export function toListActor(change: LoopLatestChange): Actor {
  if (change.who.kind === "qbrix") return { kind: "qbrix" };
  if (change.via) {
    return { kind: "connection", name: change.via.client ?? "a client", onBehalfOf: change.who.name ?? "someone" };
  }
  return { kind: "member", name: change.who.name ?? "Someone" };
}

export function latestEvent(change: LoopLatestChange): string {
  return `${actorName(toListActor(change))} ${change.verb} it.`;
}

export function rowTime(at: string | null, now: number): string {
  if (!at) return "";
  const ms = Date.parse(at);
  if (isSameDay(ms, now)) return format(ms, "HH:mm");
  return format(ms, now - ms < WEEK_MS ? "EEE" : "d MMM");
}

export function pausesByLoop(loops: LoopListItem[], pauses: ChangeEntry[]): Map<string, Pause> {
  const found = new Map<string, Pause>();
  for (const loop of loops) {
    const pause = pauseOf(
      loop,
      pauses.filter((entry) => entry.target.id === loop.id),
    );
    if (pause) found.set(loop.id, pause);
  }
  return found;
}

export function alertCount(loops: LoopListItem[]): number {
  return loops.filter((loop) => loop.alerts.length > 0).length;
}

/** qbrix's own pauses are told by their alerts, so their changes aren't second items. asks come from the
    inbox, so the changes' own waiting entries aren't a second item either */
export function workspaceEvents(
  { recent, alerts, asks, milestones }: { recent: ChangeEntry[]; alerts: Alert[]; asks: ChangeEntry[]; milestones: LoopMilestone[] },
  now: number,
): HeaderEvent[] {
  const named = recent.filter(
    (entry) =>
      (entry.target.type === "loop" || entry.target.type === "metric") && entry.status !== "waiting" && !isQbrixPause(entry),
  );
  return [
    ...named.map((entry) => toHeaderEvent(entry)),
    ...asks.map((entry): HeaderEvent => ({ ...toHeaderEvent(entry), ask: true })),
    ...milestones.map(milestoneToHeaderEvent),
    ...alertEvents(alerts, now),
  ];
}

export function alertLines(alerts: Alert[]): Map<string, string> {
  const lines = new Map<string, string>();
  for (const alert of [...alerts].filter(isOpen).sort((a, b) => Date.parse(a.opened_at) - Date.parse(b.opened_at))) {
    if (!lines.has(alert.loop.id)) lines.set(alert.loop.id, alertLine(alert));
  }
  return lines;
}
