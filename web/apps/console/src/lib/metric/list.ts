import type { Metric } from "@/lib/api/types";
import type { FactValue } from "@/lib/header/fact";
import { ago, windowLabel } from "../loop/fact";
import { metricTypeLabel } from "./new-metric";
import { outcomeTotal, share, shortSpan } from "./page";

/** "Conversion · 24 hours · version 1.0" */
export function metricLine(metric: Pick<Metric, "type" | "window_seconds" | "version">): string {
  return `${metricTypeLabel(metric.type)} · ${windowLabel(metric.window_seconds)} · version ${metric.version}`;
}

export function perMinute(value: number): string {
  if (value > 0 && value < 10) return String(Math.round(value * 10) / 10);
  return Math.round(value).toLocaleString("en");
}

/** "Now 31 a minute · median wait 2 min · 0.1% late" */
export function healthLine(metric: Pick<Metric, "health">): string {
  const health = metric.health;
  if (!health) return "Now — a minute · median wait — · — late";
  const wait = health.median_wait_seconds === null ? "—" : shortSpan(health.median_wait_seconds);
  const late = health.late_share === null ? "—" : share(health.late_share);
  return `Now ${perMinute(health.outcomes_per_minute)} a minute · median wait ${wait} · ${late} late`;
}

export function metricsCounters(metrics: Metric[], updatedAt: number, now: number): Record<string, string | undefined> {
  return {
    count: String(metrics.length),
    updated: updatedAt ? ago(new Date(updatedAt).toISOString(), now) : undefined,
  };
}

export function metricsFacts(metrics: Metric[]): Record<string, FactValue | undefined> {
  const healths = metrics.flatMap((metric) => (metric.health ? [metric.health] : []));
  if (healths.length === 0) return {};
  const learned = healths.reduce((sum, health) => sum + health.counts.learned, 0);
  const outcomes = healths.reduce((sum, health) => sum + outcomeTotal(health.counts), 0);
  return {
    arriving: String(healths.filter((health) => health.outcomes_per_minute > 0).length),
    outcomes: perMinute(healths.reduce((sum, health) => sum + health.outcomes_per_minute, 0)),
    learnedFrom: outcomes > 0 ? share(learned / outcomes) : undefined,
  };
}
