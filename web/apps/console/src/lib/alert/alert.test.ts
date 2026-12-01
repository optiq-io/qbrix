import { describe, expect, it } from "vitest";
import type { Alert, LoopResults } from "@/lib/api/types";
import {
  alertEvents,
  alertPins,
  metricsStoppedSince,
  recoveredLine,
  signalDetail,
  warnedSince,
} from "./alert";

const NOW = new Date(2026, 11, 2, 12, 0).getTime();
const AT = (hour: number, minute: number, day = 2) => new Date(2026, 11, day, hour, minute).toISOString();

function alert(id: string, overrides: Partial<Alert> = {}): Alert {
  return {
    id,
    signal: "outcomes_stopped",
    opened_at: AT(9, 40),
    resolved_at: null,
    resolution: null,
    resolved_by: null,
    loop: { id: "l1", key: "checkout-headline", name: "Checkout headline" },
    cycle_id: "c1",
    evidence: {
      signal: "outcomes_stopped",
      decisions_since_outcome: 1240,
      usual_decisions_per_outcome: 18.5,
      last_outcome_at: AT(9, 2),
      silent_since: AT(9, 2),
      window_sec: 300,
      checked_at: AT(9, 40),
    },
    pieces: [
      { kind: "loop", text: null, name: "Checkout headline" },
      { kind: "text", text: " stopped receiving outcomes: none in its last 1,240 decisions.", name: null },
    ],
    ...overrides,
  };
}

const cleared = (id: string, resolvedAt: string) => alert(id, { resolved_at: resolvedAt, resolution: "cleared" });

function health(outcomes: LoopResults["health"]["outcomes"]): LoopResults["health"] {
  return { alerts: [], decision_errors: 0, outcomes, last_outcome_at: null, last_learned_at: null, ledger_lag_ms: null };
}

describe("alertEvents", () => {
  it("pins an open alert at when it opened, with its signal as context", () => {
    const [event] = alertEvents([alert("a1")], NOW);
    expect(event).toMatchObject({ id: "a1", alert: true, source: "qbrix", context: "outcomes stopped", at: Date.parse(AT(9, 40)) });
    expect(event.pieces[0]).toEqual({ kind: "loop", name: "Checkout headline", href: "/next/loops/checkout-headline" });
  });

  it("reads a cleared warning as an ordinary item, saying how long it lasted", () => {
    const [event] = alertEvents([cleared("a1", AT(11, 50))], NOW);
    expect(event.alert).toBeUndefined();
    expect(event.pieces.map((token) => ("text" in token ? token.text : token.kind === "loop" ? token.name : ""))).toEqual([
      "Checkout headline",
      " receives outcomes again, after 2 h 10 m.",
    ]);
  });

  it("leaves a safety pause's recovery to its resume, and a week-old recovery out", () => {
    const resumed = alert("p", { signal: "decision_errors", resolved_at: AT(11, 0), resolution: "resumed" });
    const old = cleared("old", new Date(2026, 10, 24, 9, 0).toISOString());
    expect(alertEvents([resumed, old], NOW)).toEqual([]);
  });
});

describe("recoveredLine", () => {
  it("says how the alert ended and after how long", () => {
    expect(recoveredLine(cleared("a1", AT(12, 50)))).toBe("Recovered · cleared after 3 h 10 m");
    const resumed = alert("p", {
      resolved_at: AT(11, 44),
      resolution: "resumed",
      resolved_by: { kind: "member", user_id: "ada", name: "Ada" },
    });
    expect(recoveredLine(resumed)).toBe("Recovered · resumed by Ada after 2 h 4 m");
    expect(recoveredLine({ ...resumed, resolution: "retired" })).toBe("Ended · retired by Ada after 2 h 4 m");
  });
});

describe("signalDetail", () => {
  it("reads outcomes stopped from what the alert recorded", () => {
    expect(signalDetail(alert("a1"), undefined, NOW)).toBe("none in its last 1,240 decisions");
  });

  it("reads outcomes not learned from the hour the rail shows", () => {
    const notLearned = alert("a2", {
      signal: "outcomes_not_learned",
      evidence: {
        signal: "outcomes_not_learned",
        rate: 0.2,
        not_learned: 20,
        outcomes: 100,
        reasons: { late: 20 },
        window_minutes: 60,
        checked_at: AT(9, 40),
      },
    });
    const live = health({ learned: 82, invalid: 0, late: 12, duplicate: 6 });
    expect(signalDetail(notLearned, live, NOW)).toBe("12% late · 6% duplicate, last hour");
    expect(signalDetail(notLearned, health({ learned: 10, invalid: 0, late: 0, duplicate: 0 }), NOW)).toBe(
      "20% late, last hour",
    );
  });

  it("reads calls stopped with the hour it went quiet and yesterday's count", () => {
    const calls = alert("a3", {
      signal: "calls_stopped",
      evidence: {
        signal: "calls_stopped",
        calls_same_hour_yesterday: 412,
        silent_since: AT(9, 0),
        yesterday_hour_start: AT(9, 0, 1),
        checked_at: AT(10, 1),
      },
    });
    expect(signalDetail(calls, undefined, NOW)).toBe("none since 09:00 · 412 the same hour yesterday");
  });
});

describe("the chart and metrics", () => {
  it("pins an open warning in amber and fades from the oldest", () => {
    const open = [alert("a1"), alert("a2", { opened_at: AT(8, 0) })];
    expect(alertPins(open, NOW).map((pin) => [pin.entryId, pin.tone])).toEqual([
      ["a1", "part"],
      ["a2", "part"],
    ]);
    expect(warnedSince(open)).toBe(Date.parse(AT(8, 0)));
    expect(warnedSince([alert("p", { signal: "decision_errors" })])).toBeUndefined();
  });

  it("marks a metric whose outcomes stopped on a loop it serves", () => {
    const metrics = [
      { id: "m1", loops: [{ id: "l1" }] },
      { id: "m2", loops: [{ id: "other" }] },
    ];
    const stopped = metricsStoppedSince(metrics, [alert("a1"), cleared("a2", AT(11, 0))]);
    expect([...stopped]).toEqual([["m1", Date.parse(AT(9, 40))]]);
  });
});
