import { describe, expect, it } from "vitest";
import type { Metric } from "@/lib/api/types";
import { healthLine, metricLine, metricsCounters, metricsFacts, perMinute } from "./list";

const METRIC: Metric = {
  id: "m1",
  name: "checkout_completed",
  type: "conversion",
  range: null,
  version: "1.0",
  semantic: "Payment confirmed on the payment sheet",
  window_seconds: 86_400,
  loops: [],
};

const COUNTS = { learned: 0, late: 0, duplicate: 0, unattributed: 0, invalid: 0 };

function live(perMinuteNow: number, counts = COUNTS, wait: number | null = 120, late: number | null = 0.001): Metric {
  return {
    ...METRIC,
    health: {
      outcomes_per_minute: perMinuteNow,
      median_wait_seconds: wait,
      late_share: late,
      pulse: Array(30).fill(0),
      buckets: Array(25).fill(0),
      counts,
    },
  };
}

describe("metricLine", () => {
  it("reads type, window and version", () => {
    expect(metricLine(METRIC)).toBe("Conversion · 24 hours · version 1.0");
  });

  it("names a window over a day in days", () => {
    expect(metricLine({ ...METRIC, type: "value", window_seconds: 604_800, version: "1.2" })).toBe(
      "Value · 7 days · version 1.2",
    );
  });
});

describe("metricsCounters", () => {
  const now = Date.parse("2026-11-04T12:00:00Z");

  it("counts the metrics and says when the list was read", () => {
    expect(metricsCounters([METRIC, METRIC], now - 40_000, now)).toEqual({ count: "2", updated: "40 seconds ago" });
  });

  it("leaves updated out before the first read", () => {
    expect(metricsCounters([], 0, now)).toEqual({ count: "0", updated: undefined });
  });
});

describe("perMinute", () => {
  it("keeps a tenth below ten and rounds above it", () => {
    expect([perMinute(0), perMinute(0.4), perMinute(2), perMinute(31.4), perMinute(2310.2)]).toEqual([
      "0",
      "0.4",
      "2",
      "31",
      "2,310",
    ]);
  });
});

describe("healthLine", () => {
  it("reads the rate now, the median wait and the share late", () => {
    expect(healthLine(live(31.4))).toBe("Now 31 a minute · median wait 2 min · 0.1% late");
  });

  it("shows a dash where nothing has arrived in seven days", () => {
    expect(healthLine(live(0, COUNTS, null, null))).toBe("Now 0 a minute · median wait — · — late");
  });
});

describe("metricsFacts", () => {
  it("counts the metrics arriving, sums the rate and shares what was learned", () => {
    const a = live(31, { ...COUNTS, learned: 98, late: 2 });
    const b = live(0, { ...COUNTS, learned: 0, invalid: 0 });
    const c = live(4.5, { ...COUNTS, learned: 50, duplicate: 50 });
    expect(metricsFacts([a, b, c])).toEqual({ arriving: "2", outcomes: "36", learnedFrom: "74%" });
  });

  it("leaves learned from as a dash with no outcomes", () => {
    expect(metricsFacts([live(0)])).toEqual({ arriving: "0", outcomes: "0", learnedFrom: undefined });
  });

  it("serves nothing before health arrives", () => {
    expect(metricsFacts([METRIC])).toEqual({});
  });
});
