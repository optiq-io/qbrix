import { format, isSameDay } from "date-fns";
import type { ChangeData, ChangeDiff, ChangeTarget } from "@qbrix/ui/next/change";
import { actorName, type Actor } from "@qbrix/ui/next/entity";
import type { SharePin } from "@qbrix/ui/next/share-chart";
import type { RailEntry } from "@qbrix/ui/next/time-rail";
import { routes } from "../../config/routes";
import type { AutonomyLevel, ChangeActorMark, ChangeEntry, LoopMilestone } from "@/lib/api/types";
import { kindLabel, levelWord } from "../connection/level";
import type { HeaderEvent, Token } from "@/lib/header/token";

const QBRIX: Actor = { kind: "qbrix" };

function toActor(mark: ChangeActorMark | null): Actor {
  if (mark?.kind === "connection") {
    return { kind: "connection", name: mark.name ?? "a client", onBehalfOf: mark.on_behalf_of ?? "someone" };
  }
  if (mark?.kind === "member") {
    return { kind: "member", name: mark.name ?? "Someone", via: mark.via ?? undefined };
  }
  return QBRIX;
}

export function actorOf(entry: ChangeEntry): Actor {
  return toActor(entry.pieces.find((piece) => piece.kind === "actor")?.actor ?? null);
}

function tokens(entry: ChangeEntry): Token[] {
  return entry.pieces.map((piece): Token => {
    if (piece.kind === "actor") return { kind: "actor", actor: toActor(piece.actor) };
    if (piece.kind === "text") return { kind: "text", text: piece.text ?? "" };
    if (piece.kind === "metric" && piece.name) return { kind: "metric", name: piece.name, href: routes.next.metric(piece.name) };
    return { kind: piece.kind, name: piece.name ?? "" };
  });
}

/** a change's fields as the console reads them: a connection's levels by their labels */
export function changeDiff(entry: ChangeEntry): ChangeEntry["diff"] {
  if (entry.kind !== "connection.levels") return entry.diff;
  const word = (level: string | null) => (level === null ? null : levelWord(level as AutonomyLevel));
  return entry.diff.map(({ field, before, after }) => ({
    field: kindLabel(field),
    before: word(before),
    after: word(after),
  }));
}

function differences(entry: ChangeEntry): ChangeDiff[] {
  return changeDiff(entry).map(({ field, before, after }) => ({
    field,
    before: before ?? undefined,
    after: after ?? undefined,
  }));
}

function atMs(entry: ChangeEntry): number {
  return entry.at ? Date.parse(entry.at) : 0;
}

/** an alert reads as what happened and its stored reason, with no chips or quote */
export function toHeaderEvent(entry: ChangeEntry, alert = false): HeaderEvent {
  const reason = entry.reason ?? undefined;
  return {
    id: entry.id,
    kind: entry.kind,
    at: atMs(entry),
    firstAt: entry.count > 1 && entry.first_at ? Date.parse(entry.first_at) : undefined,
    pieces: tokens(entry),
    diff: alert ? [] : differences(entry),
    reason: alert ? undefined : reason,
    context: alert ? reason : undefined,
    source: actorName(actorOf(entry)),
    alert: alert || undefined,
  };
}

/** a milestone: nobody's change, so it has no actor, reason or undo */
export function milestoneToHeaderEvent(event: LoopMilestone): HeaderEvent {
  return {
    id: event.id,
    kind: event.kind,
    at: Date.parse(event.at),
    firstAt: event.count > 1 && event.first_at ? Date.parse(event.first_at) : undefined,
    pieces: event.pieces.map((piece): Token =>
      piece.kind === "text" ? { kind: "text", text: piece.text ?? "" } : { kind: piece.kind, name: piece.name ?? "" },
    ),
    diff: event.diff.map(({ field, before, after }) => ({
      field,
      before: before ?? undefined,
      after: after ?? undefined,
    })),
    source: event.source,
  };
}

function targetOf(entry: ChangeEntry): ChangeTarget {
  const named = entry.pieces.find((piece) => piece.kind === "loop" || piece.kind === "metric");
  if (named?.kind === "metric" && named.name) return { kind: "metric", name: named.name, href: routes.next.metric(named.name) };
  if (named?.name) return { kind: "loop", name: named.name };
  const texts = entry.pieces.filter((piece) => piece.kind === "text");
  return { kind: "other", name: texts[1]?.text?.trim() ?? "" };
}

function verbOf(entry: ChangeEntry): string {
  return entry.pieces.find((piece) => piece.kind === "text")?.text?.trim() ?? "";
}

function askedOf(entry: ChangeEntry): ChangeData["asked"] {
  if (entry.status === "waiting" || entry.status === "declined") return entry.status;
  return undefined;
}

function tagOf(entry: ChangeEntry): ChangeData["tag"] {
  if (entry.undone_by) return { label: `Undone by ${entry.undone_by.who.name ?? "qbrix"}` };
  if (entry.decision?.answer === "declined") return { label: `Declined by ${entry.decision.who.name ?? "someone"}` };
  return undefined;
}

export function toChangeData(entry: ChangeEntry, now: number): ChangeData {
  const at = atMs(entry);
  return {
    actor: actorOf(entry),
    verb: verbOf(entry),
    target: targetOf(entry),
    diff: differences(entry),
    note: entry.note ?? undefined,
    reason: entry.reason ?? undefined,
    // the rail already says the time of a change made today
    asked: askedOf(entry),
    declineReason: entry.decision?.answer === "declined" ? (entry.decision.reason ?? undefined) : undefined,
    time: isSameDay(at, now) ? "" : format(at, "HH:mm"),
    tag: tagOf(entry),
  };
}

export function toRailEntry(entry: ChangeEntry, cycleStart: number, now: number): RailEntry {
  const at = atMs(entry);
  return {
    key: entry.id,
    kind: entry.kind === "loop.create" ? "origin" : entry.kind === "loop.pause" ? "pause" : "tick",
    at: isSameDay(at, now) ? format(at, "HH:mm") : format(at, "d MMM"),
    state: at >= cycleStart ? "live" : "sealed",
  };
}

export function sentence(entry: ChangeEntry): string {
  return entry.pieces
    .map((piece) => (piece.kind === "actor" ? actorName(toActor(piece.actor)) : (piece.text ?? piece.name ?? "")))
    .join("");
}

function moved({ before, after }: ChangeEntry["diff"][number]): string {
  if (before !== null && after !== null) return `${before} → ${after}`;
  return after !== null ? `+ ${after}` : `− ${before}`;
}

export function toPin(entry: ChangeEntry): SharePin {
  const at = atMs(entry);
  return {
    at,
    entryId: entry.id,
    actor: actorOf(entry),
    title: sentence(entry),
    detail: [...changeDiff(entry).map(moved), format(at, "d MMM")].join("  ·  "),
  };
}
