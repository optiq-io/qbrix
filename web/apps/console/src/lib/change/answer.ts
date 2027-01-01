import { format, isSameDay } from "date-fns";
import type { ChangeData } from "@qbrix/ui/components/change";
import type { ChangeEntry, InboxAsked, LoopCycle, LoopResults } from "@/lib/api/types";
import { chancesOf } from "../loop/chances";
import { kindDoing } from "../connection/level";
import { toChangeData } from "../loop/event";

type Reader = { id: string; role: string } | null;

/** only the connection's own person answers, and a viewer never does */
export function canAnswer(entry: ChangeEntry, reader: Reader): boolean {
  return (
    entry.status === "waiting" &&
    entry.via !== null &&
    reader !== null &&
    reader.role !== "viewer" &&
    entry.who.user_id === reader.id
  );
}

function clock(at: string | null, now: number): string {
  if (!at) return "";
  const time = Date.parse(at);
  return isSameDay(time, now) ? format(time, "HH:mm") : format(time, "d MMM, HH:mm");
}

function eyebrow(entry: ChangeEntry, now: number): string {
  const { decision } = entry;
  if (entry.status === "waiting") return `asked at ${clock(entry.asked_at, now)}`;
  if (decision) return `${decision.answer} at ${clock(decision.at, now)}`;
  return clock(entry.at, now);
}

function badge(entry: ChangeEntry, mine: boolean): ChangeData["status"] {
  switch (entry.status) {
    case "waiting":
      return mine ? { state: "new", label: "Waiting on you" } : { label: `Waiting on ${entry.who.name ?? "someone"}` };
    case "declined":
      return { label: "Declined" };
    case "undone":
      return { label: "Undone" };
    default:
      return { state: "ok", label: "Applied" };
  }
}

export function answerTag(entry: ChangeEntry, now: number): string | undefined {
  const { decision } = entry;
  if (!decision) return undefined;
  const answered = decision.answer === "approved" ? "Approved" : "Declined";
  const where = decision.where ? ` in ${decision.where}` : "";
  return `${answered} by ${decision.who.name ?? "someone"}${where} · ${clock(decision.at, now)}`;
}

export function toChangePage(entry: ChangeEntry, reader: Reader, now: number): ChangeData {
  const mine = canAnswer(entry, reader);
  const tag = answerTag(entry, now);
  return {
    ...toChangeData(entry, now),
    time: "",
    context: eyebrow(entry, now),
    status: badge(entry, mine),
    waitingOn: entry.status === "waiting" && !mine ? (entry.who.name ?? "someone") : undefined,
    tag: tag ? { label: tag } : undefined,
  };
}

/** an answered change on a phone: declined, it keeps only the decliner's reason */
export function toChangeResult(entry: ChangeEntry, page: ChangeData): ChangeData {
  return entry.status === "declined" ? { ...page, reason: undefined } : page;
}

export function startsCycle(entry: ChangeEntry): boolean {
  return entry.status === "waiting" && entry.diff.some((difference) => difference.field === "cycle");
}

/** a change whose sentence is its whole consequence; one that starts a cycle shows its before and after first */
export function approvesInline(entry: ChangeEntry): boolean {
  return !startsCycle(entry);
}

export function approveLabel(entry: ChangeEntry): string {
  const cycle = entry.diff.find((difference) => difference.field === "cycle")?.after;
  if (cycle) return `Approve and start cycle ${cycle}`;
  const asked = entry.verb.replace(/^asks to /, "").replace(/ of$/, "");
  return `Approve and ${asked}`;
}

/** what approving with the level raised lets the connection do from now on; null for a kind with no level */
export function raiseLine(client: string, kinds: string[]): string | null {
  const doing = kinds.flatMap((kind) => kindDoing(kind) ?? []);
  return doing.length > 0 ? `From now on, let your ${client} connection ${doing.join(" and ")} and tell you after` : null;
}

export function askedHint({ count, approved }: InboxAsked): string {
  return `Asked ${count} ${count === 1 ? "time" : "times"} this month; you approved ${approved}.`;
}

type SnapshotOption = { key: string; name: string; config?: unknown };

function optionsOf(snapshot: Record<string, unknown> | null): SnapshotOption[] {
  const options = snapshot?.options;
  return Array.isArray(options) ? (options as SnapshotOption[]) : [];
}

export function newOptions(entry: ChangeEntry): { key: string; name: string; config: string }[] {
  const before = new Set(optionsOf(entry.before).map((option) => option.key));
  return optionsOf(entry.after)
    .filter((option) => !before.has(option.key))
    .map((option) => ({ key: option.key, name: option.name, config: JSON.stringify(option.config ?? {}) }));
}

export type ShiftRow = { key: string; name: string; share: number | null; added?: boolean };

export type CycleShift = {
  now: { cycle: string; since: string | null; rows: ShiftRow[] };
  after: { cycle: string; caption: string; rows: ShiftRow[] };
};

export function cycleShift(entry: ChangeEntry, results: LoopResults | null | undefined): CycleShift | null {
  const cycle = entry.diff.find((difference) => difference.field === "cycle");
  if (!cycle?.before || !cycle.after) return null;
  const shares = new Map(results?.share?.options.map((option) => [option.key, option.share]) ?? []);
  const before = optionsOf(entry.before);
  const after = optionsOf(entry.after);
  const kept = new Set(before.map((option) => option.key));
  const even = after.length > 0 ? 1 / after.length : null;
  const chances = chancesOf(entry.after?.cycle as Pick<LoopCycle, "controls"> | undefined);
  const first = (key: string) => (chances ? (chances.options[key] ?? 0) / 100 : even);
  const started = results?.cycle?.started_at ?? null;
  return {
    now: {
      cycle: cycle.before,
      since: started ? format(Date.parse(started), "d MMM") : null,
      rows: before.map((option) => ({ key: option.key, name: option.name, share: shares.get(option.key) ?? null })),
    },
    after: {
      cycle: cycle.after,
      caption: chances ? "set chances" : "even start",
      rows: after.map((option) => ({ key: option.key, name: option.name, share: first(option.key), added: !kept.has(option.key) })),
    },
  };
}
