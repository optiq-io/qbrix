import { format, isSameDay } from "date-fns";
import type { Alert } from "@/lib/api/types";
import type { Fact } from "@/lib/header/fact";
import { windowLabel } from "../loop/fact";

function when(iso: string, now: number): { value: string; caption?: string } {
  const at = Date.parse(iso);
  return { value: format(at, "HH:mm"), caption: isSameDay(at, now) ? undefined : format(at, "d MMM") };
}

const count = (value: number) => value.toLocaleString("en");

export function alertFacts(alert: Alert, now: number): Fact[] {
  const opened: Fact = { key: "opened", label: "Opened", ...when(alert.opened_at, now) };
  const evidence = alert.evidence;
  if (!evidence || evidence.signal !== alert.signal) return [opened];

  if (evidence.signal === "outcomes_stopped") {
    return [
      { key: "since", label: "No outcome in", value: count(evidence.decisions_since_outcome), caption: "decisions" },
      {
        key: "usually",
        label: "Usually",
        value: evidence.usual_decisions_per_outcome === null ? "—" : count(evidence.usual_decisions_per_outcome),
        caption: "per outcome",
      },
      {
        key: "last",
        label: "Last outcome",
        ...(evidence.last_outcome_at ? when(evidence.last_outcome_at, now) : { value: "none yet" }),
      },
      { key: "window", label: "Window", value: windowLabel(evidence.window_sec) },
    ];
  }
  if (evidence.signal === "outcomes_not_learned") {
    return [
      {
        key: "rate",
        label: "Not learned",
        value: `${Math.round(evidence.rate * 100)}%`,
        caption: `of ${count(evidence.outcomes)} outcomes`,
      },
      ...(["late", "duplicate", "invalid"] as const).map((reason) => ({
        key: reason,
        label: reason[0].toUpperCase() + reason.slice(1),
        value: count(evidence.reasons[reason] ?? 0),
      })),
    ];
  }
  if (evidence.signal === "calls_stopped") {
    return [
      { key: "since", label: "No calls since", ...when(evidence.silent_since, now) },
      {
        key: "yesterday",
        label: "Same hour yesterday",
        value: count(evidence.calls_same_hour_yesterday),
        caption: "calls",
      },
      opened,
    ];
  }
  return [opened];
}
