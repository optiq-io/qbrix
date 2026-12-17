import { differenceInCalendarDays, format, isSameDay } from "date-fns";
import type { Actor } from "@qbrix/ui/components/entity";
import type { OrbState } from "@qbrix/ui/components/orb";
import type { Alert, ChangeEntry, Inbox, InboxItem, MentionEntry } from "@/lib/api/types";
import { alertLine, isOpen, isWarning, recoveredLine } from "../alert/alert";
import type { EyebrowToken } from "@/lib/header/status";
import { actorOf, sentence } from "../loop/event";
import { mentionLabel, mentionVerb } from "../loop/mention";

export type InboxSection = "waiting" | "alerts" | "notified" | "suggestions";

type RowBase = { key: string; actor: Actor; loop: string; time: string; line: string; sub?: string };

export type ChangeRow = RowBase & { kind: "change"; section: "waiting" | "notified"; entry: ChangeEntry };

/** an open alert sits under alerts; one that ended sits under notified, with how it ended */
export type AlertRow = RowBase & { kind: "alert"; section: "alerts" | "notified"; alert: Alert; ended?: string };

/** "Launch it?": a pull request naming a draft merged. it stays until the draft launches or is deleted */
export type LaunchRow = RowBase & {
  kind: "launch";
  section: "suggestions";
  loopKey: string;
  pieces: NonNullable<InboxItem["pieces"]>;
  mention: MentionEntry;
};

export type InboxRow = ChangeRow | AlertRow | LaunchRow;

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

function isLaunch(
  item: InboxItem,
): item is InboxItem & { loop: NonNullable<InboxItem["loop"]>; pull_request: MentionEntry } {
  return item.kind === "launch" && item.loop !== null && item.pull_request !== null;
}

/** a warning and a suggestion open beside the list; a safety pause resumes in its row */
export function isSelectable(row: InboxRow): boolean {
  if (row.kind === "alert") return row.section === "alerts" && isWarning(row.alert);
  return true;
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

export function launchKey(loopKey: string): string {
  return `launch-${loopKey}`;
}

function launchRow(item: InboxItem & { loop: NonNullable<InboxItem["loop"]>; pull_request: MentionEntry }, now: number): LaunchRow {
  const pieces = item.pieces ?? [];
  return {
    kind: "launch",
    key: launchKey(item.loop.key),
    section: "suggestions",
    actor: { kind: "github" },
    loop: item.loop.name,
    loopKey: item.loop.key,
    time: itemTime(item.at, now),
    line: pieces.map((piece) => piece.text ?? piece.name ?? "").join(""),
    sub: `${mentionLabel(item.pull_request)} ${mentionVerb(item.pull_request)}`,
    pieces,
    mention: item.pull_request,
  };
}

export function waitingChanges(inbox: Inbox): ChangeEntry[] {
  return inbox.waiting.filter(isChange).map((item) => item.change);
}

export function inboxSections(inbox: Inbox, now: number): InboxSections {
  return {
    waiting: inbox.waiting.filter(isChange).map((item) => changeRow("waiting", item, now)),
    alerts: inbox.alerts.filter(isOpenAlert).map((item) => alertRow(item, now)),
    notified: inbox.notified.flatMap((item) => {
      if (isChange(item)) return [changeRow("notified", item, now)];
      return isEnded(item) ? [alertRow(item, now)] : [];
    }),
    suggestions: inbox.suggestions.filter(isLaunch).map((item) => launchRow(item, now)),
  };
}

export const INBOX_ORDER: InboxSection[] = ["waiting", "alerts", "notified", "suggestions"];

export function nextInboxRow(sections: InboxSections, answered: string): InboxRow | null {
  return INBOX_ORDER.flatMap((section) => sections[section]).find((row) => row.key !== answered) ?? null;
}

/** what opens beside the list when nothing was picked: a waiting change, then a warning, then a suggestion */
export function firstOpened(sections: InboxSections): string | null {
  const row = [...sections.waiting, ...sections.alerts, ...sections.suggestions].find(isSelectable);
  return row?.key ?? null;
}

/** the pane's status when nothing opens beside the list: a safety pause resumes from its row */
export function paneStatus(sections: InboxSections): { phrase: string; hint: string; orb?: OrbState } {
  if (sections.alerts.length > 0) return { phrase: "needs a look.", hint: "A paused loop resumes from its row." };
  return {
    ...(sections.waiting.length === 0 && { orb: "breathing" as const }),
    phrase: "is clear.",
    hint: "When a connection asks first, its change opens here with what it will do, and you approve or decline it in place.",
  };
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
