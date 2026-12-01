import { differenceInCalendarDays, format, isSameDay } from "date-fns";
import type { Actor } from "@qbrix/ui/next/entity";
import type { Alert, ChangeEntry, Inbox, InboxItem } from "@/lib/api/types";
import { alertLine, isOpen, isWarning, recoveredLine } from "../alert/alert";
import type { EyebrowToken } from "@/lib/header/status";
import { actorOf, sentence } from "../loop/event";

export type InboxSection = "waiting" | "alerts" | "notified";

type RowBase = { key: string; actor: Actor; loop: string; time: string; line: string };

export type ChangeRow = RowBase & { kind: "change"; section: "waiting" | "notified"; entry: ChangeEntry };

/** an open alert sits under alerts; one that ended sits under notified, with how it ended */
export type AlertRow = RowBase & { kind: "alert"; section: "alerts" | "notified"; alert: Alert; ended?: string };

export type InboxRow = ChangeRow | AlertRow;

export type InboxSections = Record<InboxSection, InboxRow[]>;

function isChange(item: InboxItem): item is InboxItem & { change: ChangeEntry } {
  return item.kind === "change" && item.change !== null;
}

function isAlert(item: InboxItem): item is InboxItem & { alert: Alert } {
  return (item.kind === "safety_pause" || item.kind === "warning") && item.alert !== null;
}

function isOpenAlert(item: InboxItem): item is InboxItem & { alert: Alert } {
  return isAlert(item) && isOpen(item.alert);
}

function isEnded(item: InboxItem): item is InboxItem & { alert: Alert } {
  return isAlert(item) && !isOpen(item.alert);
}

/** a warning opens beside the list; a safety pause resumes in its row */
export function isSelectable(row: InboxRow): boolean {
  return row.kind === "change" || (row.section === "alerts" && isWarning(row.alert));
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
    kind: "change",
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
  const open = isOpen(alert);
  return {
    kind: "alert",
    key: alert.id,
    section: open ? "alerts" : "notified",
    actor: { kind: "qbrix" },
    loop: alert.loop.name,
    time: itemTime(item.at, now),
    line: alertLine(alert),
    alert,
    ended: open ? undefined : recoveredLine(alert),
  };
}

/** launch suggestions are left out until the inbox draws them */
export function inboxSections(inbox: Inbox, now: number): InboxSections {
  return {
    waiting: inbox.waiting.filter(isChange).map((item) => changeRow("waiting", item, now)),
    alerts: inbox.alerts.filter(isOpenAlert).map((item) => alertRow(item, now)),
    notified: inbox.notified.flatMap((item) => {
      if (isChange(item)) return [changeRow("notified", item, now)];
      return isEnded(item) ? [alertRow(item, now)] : [];
    }),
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
      { kind: "counter", value: String(sections.notified.filter((row) => row.kind === "change").length) },
      { kind: "text", text: " done on their own this week" },
    ],
  ];
}
