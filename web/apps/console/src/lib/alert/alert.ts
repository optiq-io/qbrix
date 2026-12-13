import { format, isSameDay } from "date-fns";
import type { Actor } from "@qbrix/ui/components/entity";
import type { SharePin } from "@qbrix/ui/components/share-chart";
import { routes } from "../../config/routes";
import type {
  Alert,
  AlertSignal,
  CallsStoppedEvidence,
  LoopResults,
  OutcomesNotLearnedEvidence,
  OutcomesStoppedEvidence,
} from "@/lib/api/types";
import type { HeaderEvent, Token } from "@/lib/header/token";
import { duration } from "../loop/pause";

const WEEK_MS = 7 * 24 * 60 * 60_000;
const QBRIX: Actor = { kind: "qbrix" };

export const SIGNAL_WORDS: Record<AlertSignal, string> = {
  decision_errors: "decision errors",
  outcomes_stopped: "outcomes stopped",
  outcomes_not_learned: "outcomes not learned",
  calls_stopped: "calls stopped",
};

const RECOVERED_VERB: Record<Exclude<AlertSignal, "decision_errors">, string> = {
  outcomes_stopped: " receives outcomes again",
  outcomes_not_learned: " learns from its outcomes again",
  calls_stopped: " receives calls again",
};

export function isOpen(alert: Alert): boolean {
  return alert.resolved_at === null;
}

export function isWarning(alert: Pick<Alert, "signal">): boolean {
  return alert.signal !== "decision_errors";
}

/** a recovery stays in view for 7 days, as the inbox serves it */
export function recentlyRecovered(alert: Alert, now: number): boolean {
  return alert.resolved_at !== null && now - Date.parse(alert.resolved_at) < WEEK_MS;
}

export function openFor(alert: Alert): number {
  if (!alert.resolved_at) return 0;
  return Date.parse(alert.resolved_at) - Date.parse(alert.opened_at);
}

export function alertTokens(alert: Alert): Token[] {
  return alert.pieces.map((piece): Token =>
    piece.kind === "loop"
      ? { kind: "loop", name: piece.name ?? alert.loop.name, href: routes.loop(alert.loop.key) }
      : { kind: "text", text: piece.text ?? "" },
  );
}

export function alertLine(alert: Alert): string {
  return alert.pieces.map((piece) => (piece.kind === "loop" ? (piece.name ?? alert.loop.name) : (piece.text ?? ""))).join("");
}

export function alertEvent(alert: Alert): HeaderEvent {
  return {
    id: alert.id,
    kind: `alert.${alert.signal}`,
    at: Date.parse(alert.opened_at),
    pieces: alertTokens(alert),
    source: "qbrix",
    context: SIGNAL_WORDS[alert.signal],
    alert: true,
  };
}

/**
 * a warning that cleared, as an ordinary item. a safety pause recovers by a resume and every alert ends with a
 * retire: those changes are already their items.
 */
export function recoveryEvent(alert: Alert): HeaderEvent | null {
  if (alert.signal === "decision_errors" || alert.resolution !== "cleared" || !alert.resolved_at) return null;
  return {
    id: `${alert.id}.recovered`,
    kind: `alert.${alert.signal}.recovered`,
    at: Date.parse(alert.resolved_at),
    pieces: [
      { kind: "loop", name: alert.loop.name, href: routes.loop(alert.loop.key) },
      { kind: "text", text: `${RECOVERED_VERB[alert.signal]}, after ${duration(openFor(alert))}.` },
    ],
    source: "qbrix",
    context: SIGNAL_WORDS[alert.signal],
  };
}

export function alertEvents(alerts: Alert[], now: number): HeaderEvent[] {
  return alerts.flatMap((alert) => {
    if (isOpen(alert)) return [alertEvent(alert)];
    const recovery = recentlyRecovered(alert, now) ? recoveryEvent(alert) : null;
    return recovery ? [recovery] : [];
  });
}

/** how an alert ended: "Recovered · resumed by Ada after 2 h 4 m" */
export function recoveredLine(alert: Alert): string {
  const after = `after ${duration(openFor(alert))}`;
  const by = alert.resolved_by?.name ? ` by ${alert.resolved_by.name}` : "";
  if (alert.resolution === "retired") return `Ended · retired${by} ${after}`;
  if (alert.resolution === "resumed") return `Recovered · resumed${by} ${after}`;
  return `Recovered · cleared ${after}`;
}

function clock(iso: string, now: number): string {
  const at = Date.parse(iso);
  return isSameDay(at, now) ? format(at, "HH:mm") : format(at, "d MMM HH:mm");
}

function share(count: number, total: number): string {
  return `${Math.round((count / total) * 100)}%`;
}

function outcomesStopped(evidence: OutcomesStoppedEvidence): string {
  return `none in its last ${evidence.decisions_since_outcome.toLocaleString("en")} decisions`;
}

const NOT_LEARNED = ["late", "duplicate", "invalid"] as const;

function shares(counts: Partial<Record<(typeof NOT_LEARNED)[number], number>>, of: number): string[] {
  if (of <= 0) return [];
  return NOT_LEARNED.filter((reason) => (counts[reason] ?? 0) > 0).map(
    (reason) => `${share(counts[reason] ?? 0, of)} ${reason}`,
  );
}

/** the hour the rail shows when it has any; the hour that opened the alert otherwise */
function notLearned(health: LoopResults["health"] | undefined, evidence: OutcomesNotLearnedEvidence): string {
  const outcomes = health?.outcomes;
  const total = outcomes ? outcomes.learned + outcomes.invalid + outcomes.late + outcomes.duplicate : 0;
  const live = outcomes ? shares(outcomes, total) : [];
  const parts = live.length > 0 ? live : shares(evidence.reasons, evidence.outcomes);
  return `${parts.join(" · ")}, last hour`;
}

function callsStopped(evidence: CallsStoppedEvidence, now: number): string {
  const yesterday = evidence.calls_same_hour_yesterday.toLocaleString("en");
  return `none since ${clock(evidence.silent_since, now)} · ${yesterday} the same hour yesterday`;
}

export function signalDetail(alert: Alert, health: LoopResults["health"] | undefined, now: number): string | undefined {
  const evidence = alert.evidence;
  if (!evidence || evidence.signal !== alert.signal) return undefined;
  if (evidence.signal === "outcomes_stopped") return outcomesStopped(evidence);
  if (evidence.signal === "outcomes_not_learned") return notLearned(health, evidence);
  if (evidence.signal === "calls_stopped") return callsStopped(evidence, now);
  return undefined;
}

export function alertPins(alerts: Alert[], now: number): SharePin[] {
  return alerts.filter(isWarning).flatMap((alert): SharePin[] => {
    if (isOpen(alert)) {
      return [{ at: Date.parse(alert.opened_at), entryId: alert.id, actor: QBRIX, title: alertLine(alert), tone: "part" }];
    }
    const recovery = recentlyRecovered(alert, now) ? recoveryEvent(alert) : null;
    if (!recovery) return [];
    const title = recovery.pieces.map((token) => ("text" in token ? token.text : "name" in token ? token.name : "")).join("");
    return [{ at: recovery.at, entryId: recovery.id, actor: QBRIX, title }];
  });
}

export function warnedSince(alerts: Alert[]): number | undefined {
  const opened = alerts.filter((alert) => isWarning(alert) && isOpen(alert)).map((alert) => Date.parse(alert.opened_at));
  return opened.length > 0 ? Math.min(...opened) : undefined;
}

export function metricsStoppedSince(
  metrics: { id: string; loops: { id: string }[] }[],
  alerts: Alert[],
): Map<string, number> {
  const stopped = new Map<string, number>();
  for (const alert of alerts) {
    if (alert.signal !== "outcomes_stopped" || !isOpen(alert)) continue;
    const opened = Date.parse(alert.opened_at);
    for (const metric of metrics) {
      if (!metric.loops.some((loop) => loop.id === alert.loop.id)) continue;
      stopped.set(metric.id, Math.min(stopped.get(metric.id) ?? opened, opened));
    }
  }
  return stopped;
}
