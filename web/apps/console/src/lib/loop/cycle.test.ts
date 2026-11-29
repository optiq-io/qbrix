import { describe, expect, it } from "vitest";
import type { ChangeEntry, Loop, LoopCycleDetail, LoopResults } from "@/lib/api/types";
import {
  cycleActions,
  cycleDates,
  cycleFacts,
  cycleOptions,
  cycleStories,
  droppedFallback,
  engineLabel,
  nextCycleRows,
  resetConsequence,
  startConsequence,
  startCycleBody,
  type StartDraft,
} from "./cycle";

const NOW = new Date(2026, 9, 14, 12, 0).getTime();
const OCT = (day: number, hour = 9) => new Date(2026, 9, day, hour).toISOString();

const PAY = { id: "o1", key: "pay", name: "Pay in one tap", config: { headline: "Pay in one tap" } };
const RETURNS = { id: "o2", key: "returns", name: "Fewer returns", config: { headline: "Fewer returns" } };
const SHIPS = { id: "o3", key: "ships", name: "Ships today", config: {} };
const PRICE = { id: "o4", key: "price", name: "Lowest price", config: {} };

function cycle(number: number, options: LoopCycleDetail["options"], started: string, ended: string | null = null): LoopCycleDetail {
  return {
    id: `c${number}`,
    number,
    engine: "spinoza:1",
    engine_version: "1.3",
    metric_version: "1.0",
    context: null,
    started_at: started,
    ended_at: ended,
    options,
  };
}

const CYCLE_1 = cycle(1, [RETURNS, PAY, PRICE], OCT(1), OCT(3));
const CYCLE_2 = cycle(2, [PAY, RETURNS, SHIPS], OCT(3));

function results(shares: Record<string, number | null>, lift: LoopResults["lift"] = null, waiting = 0): LoopResults {
  return {
    cycle: null,
    range: "cycle",
    share: {
      since: OCT(3),
      until: OCT(14),
      step_seconds: 3600,
      options: Object.entries(shares).map(([key, share]) => ({
        key,
        name: key,
        share,
        decisions: 1000,
        sealed: 900,
        waiting,
      })),
      series: [],
    },
    lift,
    calls: { live: 0, committed: 0, outside_delivery: 0, draft: 0, paused: 0, retired: 0 },
    decisions_per_second: 0,
    health: {
      decision_errors: 0,
      outcomes: { learned: 0, late: 0, duplicate: 0 },
      last_outcome_at: null,
      last_learned_at: null,
      ledger_lag_ms: null,
    },
  };
}

function loop(overrides: Partial<Loop> = {}): Loop {
  return {
    state: "live",
    paused_from: null,
    committed: null,
    fallback: "returns",
    options: [PAY, RETURNS, SHIPS],
    cycle: CYCLE_2,
    ...overrides,
  } as Loop;
}

function change(id: string, at: string, diff: ChangeEntry["diff"] = []): ChangeEntry {
  return { id, at, diff, kind: "loop.rename", pieces: [] } as unknown as ChangeEntry;
}

describe("cycleActions", () => {
  it("opens on a live loop and one paused from live", () => {
    expect(cycleActions({ state: "live", paused_from: null })).toEqual({ open: true });
    expect(cycleActions({ state: "paused", paused_from: "live" })).toEqual({ open: true });
  });

  it("says what to do first on a committed loop, and one paused from committed", () => {
    expect(cycleActions({ state: "committed", paused_from: null })).toEqual({
      open: false,
      reason: "Reopen it first to start or reset a cycle",
    });
    expect(cycleActions({ state: "paused", paused_from: "committed" })).toEqual({
      open: false,
      reason: "Resume and reopen it first to start or reset a cycle",
    });
  });

  it("offers nothing on a draft or a retired loop", () => {
    expect(cycleActions({ state: "draft", paused_from: null })).toEqual({ open: false });
    expect(cycleActions({ state: "retired", paused_from: null })).toEqual({ open: false });
  });
});

describe("cycleOptions", () => {
  it("orders by share, inks the lead and tags what the current cycle dropped", () => {
    const rows = cycleOptions(CYCLE_1, results({ returns: 0.5, pay: 0.44, price: 0.06 }), CYCLE_2);
    expect(rows.map((row) => [row.name, row.share, row.tone, row.dropped])).toEqual([
      ["Fewer returns", "50%", "ink", false],
      ["Pay in one tap", "44%", "viz-2", false],
      ["Lowest price", "6%", "line", true],
    ]);
  });

  it("keeps the ink on the largest share when that option was dropped since", () => {
    const rows = cycleOptions(CYCLE_1, results({ returns: 0.5, pay: 0.44, price: 0.06 }), cycle(3, [PAY, SHIPS], OCT(10)));
    expect(rows.map((row) => [row.key, row.tone, row.dropped])).toEqual([
      ["returns", "ink", true],
      ["pay", "viz-2", false],
      ["price", "line", true],
    ]);
  });

  it("never tags the current cycle's own options, and shows a dash without a share", () => {
    const rows = cycleOptions(CYCLE_2, results({ pay: 0.6, returns: null }), CYCLE_2);
    expect(rows.map((row) => [row.key, row.share, row.dropped])).toEqual([
      ["pay", "60%", false],
      ["returns", "—", false],
      ["ships", "—", false],
    ]);
  });
});

describe("cycleFacts", () => {
  it("reads a running cycle's lift, decisions and waiting", () => {
    expect(cycleFacts(CYCLE_2, results({ pay: 0.6, returns: 0.4 }, { value: 0.062, early: false, since: "", until: "" }, 107))).toEqual([
      { label: "vs even split", value: "+6.2%" },
      { label: "Decisions", value: "2K" },
      { label: "Waiting to seal", value: "214" },
    ]);
  });

  it("marks early lift, and says what ended a cycle", () => {
    const facts = cycleFacts(CYCLE_1, results({ pay: 1 }, { value: -0.01, early: true, since: "", until: "" }), 2);
    expect(facts).toEqual([
      { label: "vs even split", value: "−1.0% · early" },
      { label: "Decisions", value: "1K" },
      { label: "Ended", value: "by cycle 2" },
    ]);
    expect(cycleFacts(CYCLE_1, undefined).at(-1)).toEqual({ label: "Ended", value: "on retiring" });
  });
});

describe("cycleDates", () => {
  it("reads a running cycle from its start, and an ended one as a span", () => {
    expect(cycleDates(CYCLE_2, NOW)).toBe("since 3 Oct · 11 days");
    expect(cycleDates(CYCLE_1, NOW)).toBe("1 – 3 Oct · 2 days");
    expect(cycleDates({ started_at: OCT(3, 9), ended_at: OCT(3, 14) }, NOW)).toBe("3 Oct · 5 hours");
  });
});

describe("engineLabel", () => {
  it("names the engine with the version that runs", () => {
    expect(engineLabel("spinoza:1", "1.3")).toBe("Spinoza 1.3");
    expect(engineLabel("buridan")).toBe("Buridan");
  });
});

describe("cycleStories", () => {
  it("puts a cycle's starting change in the cycle it names, and the rest by time", () => {
    const changes = [
      change("narrowed", OCT(8)),
      change("started", OCT(3), [{ field: "cycle", before: "1", after: "2" }]),
      change("launched", OCT(1), [{ field: "cycle", before: null, after: "1" }]),
    ];
    const stories = cycleStories([CYCLE_2, CYCLE_1], changes, true);
    expect(stories.get("c2")?.map((entry) => entry.id)).toEqual(["narrowed", "started"]);
    expect(stories.get("c1")?.map((entry) => entry.id)).toEqual(["launched"]);
  });

  it("tells no story for a cycle older than the changes fetched", () => {
    const stories = cycleStories([CYCLE_2, CYCLE_1], [change("narrowed", OCT(8)), change("renamed", OCT(2))], false);
    expect(stories.has("c1")).toBe(false);
    expect(stories.get("c2")?.map((entry) => entry.id)).toEqual(["narrowed"]);
  });
});

describe("startCycleBody", () => {
  const draft = (patch: Partial<StartDraft> = {}): StartDraft => ({
    rows: nextCycleRows(loop()),
    engine: "spinoza:1",
    fallback: null,
    ...patch,
  });

  it("asks for a change, since a start with nothing new is a reset", () => {
    expect(startCycleBody(draft(), loop(), "").errors).toEqual({
      form: "Change an option or the engine, or reset the cycle.",
    });
  });

  it("sends only the engine when only the engine changes", () => {
    expect(startCycleBody(draft({ engine: "leibniz:1" }), loop(), " try context ").body).toEqual({
      engine: "leibniz:1",
      reason: "try context",
    });
  });

  it("sends the kept and new options, with a key for the new one", () => {
    const rows = draft().rows.map((row) => (row.key === "ships" ? { ...row, dropped: true } : row));
    rows.push({ id: "n1", name: "Free returns, 60 days", key: null, config: "", existing: false, dropped: false });
    expect(startCycleBody(draft({ rows }), loop(), "").body).toEqual({
      options: [
        { name: "Pay in one tap", key: "pay", config: { headline: "Pay in one tap" } },
        { name: "Fewer returns", key: "returns", config: { headline: "Fewer returns" } },
        { name: "Free returns, 60 days", key: "free-returns-60-days", config: {} },
      ],
    });
  });

  it("needs another fallback when the fallback's option is dropped", () => {
    const rows = draft().rows.map((row) => (row.key === "returns" ? { ...row, dropped: true } : row));
    expect(droppedFallback(draft({ rows }), loop(), 3)).toBe("Fewer returns is dropped, so cycle 3 needs another fallback.");
    expect(startCycleBody(draft({ rows }), loop(), "").errors?.fallback).toBe(
      "Fewer returns is dropped, so cycle 3 needs another fallback.",
    );
    expect(startCycleBody(draft({ rows, fallback: "pay" }), loop(), "").body).toEqual({
      options: [
        { name: "Pay in one tap", key: "pay", config: { headline: "Pay in one tap" } },
        { name: "Ships today", key: "ships", config: {} },
      ],
      fallback: "pay",
    });
  });

  it("refuses fewer than two options and a config that isn't an object", () => {
    const rows = draft().rows.map((row) => (row.key === "pay" ? row : { ...row, dropped: true }));
    expect(startCycleBody(draft({ rows, fallback: "pay" }), loop(), "").errors?.options).toBe(
      "A cycle needs at least two options.",
    );
    const broken = draft().rows.concat({ id: "n1", name: "New", key: null, config: "[1]", existing: false, dropped: false });
    expect(startCycleBody(draft({ rows: broken }), loop(), "").errors?.rows?.n1?.config).toMatch(/JSON object/);
  });
});

describe("consequences", () => {
  it("say what a new cycle does, with a new fallback and engine named", () => {
    expect(startConsequence({ current: 2, count: 3, fallback: "Pay in one tap" })).toEqual({
      title: "Starting cycle 3 learns from scratch.",
      body: "Cycle 2 ends now and stays readable with its shares and lift. Calls get the three options at an even split, and anyone outside the delivery gets Pay in one tap, the new fallback. Nothing undoes a new cycle.",
    });
    expect(startConsequence({ current: 1, count: 2, engine: "Leibniz 1.0" }).body).toContain(
      "Calls get the two options at an even split, decided by Leibniz 1.0.",
    );
  });

  it("say what a reset does", () => {
    expect(resetConsequence(2)).toEqual({
      title: "Resetting starts cycle 3 with the same options, engine and fallback.",
      body: "Cycle 3 learns from scratch, so traffic goes back to an even split. Cycle 2 ends now and stays readable with its shares and lift. Nothing undoes a reset.",
    });
  });
});
