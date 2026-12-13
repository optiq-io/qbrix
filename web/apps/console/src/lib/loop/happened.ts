import { actorName, type Actor } from "@qbrix/ui/components/entity";
import type { Alert, ChangeEntry, LoopListItem, LoopMilestone, WeekSummary } from "@/lib/api/types";
import { isOpen, recentlyRecovered, recoveryEvent, alertLine } from "../alert/alert";
import { approvesInline, canAnswer } from "../change/answer";
import { actorOf, isQbrixPause, milestoneToHeaderEvent, sentence } from "./event";
import { isDecisionErrors } from "./pause";
import { rowTime, shareSegments } from "./list";
import type { HeaderEvent, Token } from "@/lib/header/token";

export const FEED_LINES = 20;

export type FeedItem =
  | { kind: "alert"; key: string; alert: Alert; line: string; meta: string; resumable: boolean }
  | { kind: "ask"; key: string; entry: ChangeEntry; actor: Actor; line: string; meta: string; inline: boolean }
  | { kind: "line"; key: string; at: number; actor: Actor; line: string; meta: string };

type Reader = { id: string; role: string } | null;

function plain(tokens: Token[]): string {
  return tokens
    .map((token) => {
      if (token.kind === "text") return token.text;
      if (token.kind === "actor") return actorName(token.actor);
      return token.name;
    })
    .join("");
}

function qbrixLine(event: HeaderEvent, loop: string, now: number): Extract<FeedItem, { kind: "line" }> {
  return {
    kind: "line",
    key: event.id,
    at: event.at,
    actor: { kind: "qbrix" },
    line: plain(event.pieces),
    meta: `${loop} · ${rowTime(new Date(event.at).toISOString(), now)}`,
  };
}

function changeLine(entry: ChangeEntry, now: number): Extract<FeedItem, { kind: "line" }> {
  const at = entry.at ? Date.parse(entry.at) : 0;
  return {
    kind: "line",
    key: entry.id,
    at,
    actor: actorOf(entry),
    line: sentence(entry),
    meta: `${entry.target.name ?? ""} · ${rowTime(entry.at, now)}`,
  };
}

function recoveryLine(alert: Alert, now: number): Extract<FeedItem, { kind: "line" }>[] {
  const event = recentlyRecovered(alert, now) ? recoveryEvent(alert) : null;
  return event ? [qbrixLine(event, alert.loop.name, now)] : [];
}

/** the cards first (what is open, then what waits on you), then everything that happened, newest first */
export function happened(
  input: { recent: ChangeEntry[]; alerts: Alert[]; asks: ChangeEntry[]; milestones: LoopMilestone[] },
  reader: Reader,
  now: number,
): FeedItem[] {
  const alerts = input.alerts
    .filter(isOpen)
    .sort((a, b) => Date.parse(a.opened_at) - Date.parse(b.opened_at))
    .map(
      (alert): FeedItem => ({
        kind: "alert",
        key: alert.id,
        alert,
        line: alertLine(alert),
        meta: `${alert.loop.name} · ${rowTime(alert.opened_at, now)}`,
        resumable: isDecisionErrors(alert.evidence),
      }),
    );
  const asks = input.asks.map(
    (entry): FeedItem => ({
      kind: "ask",
      key: entry.id,
      entry,
      actor: actorOf(entry),
      line: sentence(entry),
      meta: `${entry.target.name ?? ""} · ${rowTime(entry.asked_at ?? entry.at, now)}`,
      inline: canAnswer(entry, reader) && approvesInline(entry),
    }),
  );
  const asked = new Set(input.asks.map((entry) => entry.id));
  const lines = [
    ...input.recent
      .filter(
        (entry) =>
          (entry.target.type === "loop" || entry.target.type === "metric") &&
          entry.status !== "waiting" &&
          !asked.has(entry.id) &&
          !isQbrixPause(entry),
      )
      .map((entry) => changeLine(entry, now)),
    ...input.milestones.map((milestone) => qbrixLine(milestoneToHeaderEvent(milestone), milestone.loop.name, now)),
    ...input.alerts.flatMap((alert) => recoveryLine(alert, now)),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, FEED_LINES);
  return [...alerts, ...asks, ...lines];
}

export type WeekShare = { since: number; then: number; now: number };

/** the lead option's share when the week began and now, as the summary reads them; null while either is missing */
export function weekShare(loop: LoopListItem, summary: WeekSummary | undefined): WeekShare | null {
  const lead = shareSegments(loop)?.[0];
  const week = summary?.loops.find((entry) => entry.id === loop.id);
  if (!lead || !week?.share.then || !week.share.now) return null;
  const then = week.share.then.options.find((option) => option.key === lead.key)?.share;
  const now = week.share.now.options.find((option) => option.key === lead.key)?.share;
  if (then === null || then === undefined || now === null || now === undefined) return null;
  return { since: Date.parse(week.share.then.at), then, now };
}
