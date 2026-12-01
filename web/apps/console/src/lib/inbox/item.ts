import { differenceInCalendarDays, format, isSameDay } from "date-fns";
import type { Actor } from "@qbrix/ui/next/entity";
import type { Alert, ChangeEntry, Inbox, InboxItem } from "@/lib/api/types";
import type { EyebrowToken } from "@/lib/header/status";
import { actorOf, sentence } from "../loop/event";

export type InboxSection = "waiting" | "alerts" | "notified";

export type InboxRow =
  | { key: string; section: "waiting" | "notified"; actor: Actor; loop: string; time: string; line: string; entry: ChangeEntry }
  | { key: string; section: "alerts"; actor: Actor; loop: string; time: string; line: string; alert: Alert };

export type InboxSections = Record<InboxSection, InboxRow[]>;

function isChange(item: InboxItem): item is InboxItem & { change: ChangeEntry } {
  return item.kind === "change" && item.change !== null;
}

function isOpenPause(item: InboxItem): item is InboxItem & { alert: Alert } {
  return item.kind === "safety_pause" && item.alert !== null && item.alert.resolved_at === null;
}

export function itemTime(at: string, now: number): string {
  const time = Date.parse(at);
  if (isSameDay(time, now)) return format(time, "HH:mm");
  if (differenceInCalendarDays(now, time) < 7) return format(time, "EEE");
  return format(time, "d MMM");
}

function changeRow(section: "waiting" | "notified", item: InboxItem & { change: ChangeEntry }, now: number): InboxRow {
  const entry = item.change;
  return {
    key: entry.id,
    section,
    actor: actorOf(entry),
    loop: entry.target.name ?? "",
    time: itemTime(item.at, now),
    line: sentence(entry),
    entry,
  };
}

function alertRow(item: InboxItem & { alert: Alert }, now: number): InboxRow {
  const { alert } = item;
  return {
    key: alert.id,
    section: "alerts",
    actor: { kind: "qbrix" },
    loop: alert.loop.name,
    time: itemTime(item.at, now),
    line: alert.pieces.map((piece) => (piece.kind === "loop" ? (piece.name ?? "") : (piece.text ?? ""))).join(""),
    alert,
  };
}

/** warnings, recovered alerts and launch suggestions are left out until the inbox draws them */
export function inboxSections(inbox: Inbox, now: number): InboxSections {
  return {
    waiting: inbox.waiting.filter(isChange).map((item) => changeRow("waiting", item, now)),
    alerts: inbox.alerts.filter(isOpenPause).map((item) => alertRow(item, now)),
    notified: inbox.notified.filter(isChange).map((item) => changeRow("notified", item, now)),
  };
}

export const INBOX_ORDER: InboxSection[] = ["waiting", "alerts", "notified"];

export function nextInboxRow(sections: InboxSections, answered: string): InboxRow | null {
  return INBOX_ORDER.flatMap((section) => sections[section]).find((row) => row.key !== answered) ?? null;
}

export function clearEyebrow(sections: InboxSections): EyebrowToken[][] {
  return [
    [
      { kind: "counter", value: String(sections.waiting.length) },
      { kind: "text", text: " waiting" },
    ],
    [
      { kind: "counter", value: String(sections.notified.length) },
      { kind: "text", text: " done on their own this week" },
    ],
  ];
}
