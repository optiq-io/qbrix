import { describe, expect, it } from "vitest";
import type { ChangeEntry, MetricDetail, MetricLoop, MetricVersion } from "@/lib/api/types";
import {
  arrivesLine,
  deleteLine,
  deleteState,
  healthRead,
  metricFacts,
  nextVersion,
  semanticConsequence,
  share,
  shortSpan,
  versionEntries,
  windowConsequence,
  windowWas,
} from "./page";

const COUNTS = { learned: 48_198, late: 294, duplicate: 120, unattributed: 306, invalid: 12 };

const VERSION: MetricVersion = {
  version: "1.0",
  semantic: "Order confirmation page shown",
  window_seconds: 172_800,
  created_by: { id: "u1", name: "Mustafa" },
  created_at: "2026-10-01T10:00:00Z",
  reason: null,
  changed: [],
};

const METRIC: MetricDetail = {
  id: "m1",
  name: "checkout_completed",
  type: "conversion",
  range: null,
  version: "1.2",
  semantic: "Payment confirmed on the payment sheet",
  window_seconds: 86_400,
  created_at: "2026-10-01T10:00:00Z",
  updated_at: null,
  versions: [
    {
      ...VERSION,
      version: "1.2",
      semantic: "Payment confirmed on the payment sheet",
      window_seconds: 86_400,
      created_by: { id: "u2", name: "Ada" },
      created_at: "2026-10-04T10:00:00Z",
      reason: "Track checkout on the new payment sheet",
    },
    { ...VERSION, version: "1.1", window_seconds: 86_400, created_at: "2026-10-02T10:00:00Z" },
    VERSION,
  ],
  health: {
    arrival: {
      outcomes: 48_930,
      bucket_seconds: 3_600,
      buckets: [],
      half_seconds: 2_400,
      p99_seconds: 39_600,
      late_share: 0.006,
    },
    counts: COUNTS,
  },
};

const NONE = { ...METRIC.health.arrival, outcomes: 0, half_seconds: null, p99_seconds: null, late_share: null };

const loop = (name: string, state: MetricLoop["state"]): MetricLoop => ({ id: name, key: name, name, state });
const LOOPS = [
  loop("Checkout headline", "live"),
  loop("Payment button", "committed"),
  loop("Upsell banner", "paused"),
  loop("Gift wrap", "draft"),
];

describe("nextVersion", () => {
  it("makes a minor or a major", () => {
    expect(nextVersion("1.2", "minor")).toBe("1.3");
    expect(nextVersion("1.2", "major")).toBe("2.0");
    expect(nextVersion("2.9", "minor")).toBe("2.10");
  });
});

describe("figures", () => {
  it("reads arrival times and shares as the boards draw them", () => {
    expect(shortSpan(2_400)).toBe("40 min");
    expect(shortSpan(39_600)).toBe("11 h");
    expect(shortSpan(45)).toBe("45 s");
    expect(shortSpan(150)).toBe("2.5 min");
    expect(share(0.985)).toBe("98.5%");
    expect(share(1)).toBe("100%");
  });

  it("fills the header's facts, with dashes until outcomes arrive", () => {
    expect(metricFacts(METRIC)).toEqual({
      window: { value: "24 hours", caption: "conversion" },
      halfArrive: "40 min",
      mostArrive: "11 h",
      learnedFrom: "98.5%",
    });
    const empty = { ...METRIC, health: { arrival: NONE, counts: { ...COUNTS, learned: 0, late: 0, duplicate: 0, unattributed: 0, invalid: 0 } } };
    expect(metricFacts(empty)).toMatchObject({ halfArrive: undefined, mostArrive: undefined, learnedFrom: undefined });
    expect(arrivesLine(empty)).toBe("—");
    expect(arrivesLine(METRIC)).toBe("half by 40 min · 99% by 11 h");
  });

  it("says what the window was and how it arrived", () => {
    expect(windowWas(METRIC)).toBe("was 24 hours · half arrive by 40 min, 99% by 11 h");
    expect(windowWas({ ...METRIC, health: { ...METRIC.health, arrival: NONE } })).toBe("was 24 hours");
  });
});

describe("healthRead", () => {
  it("leads with what was learned and lists each problem seen", () => {
    const read = healthRead(COUNTS);
    expect(read?.lead).toBe("98.5% learned: 48,198 outcomes taught the loops.");
    expect(read?.problems.map((problem) => [problem.label, problem.count])).toEqual([
      ["Invalid", 12],
      ["Unattributed", 306],
      ["Late", 294],
      ["Duplicate", 120],
    ]);
  });

  it("leaves out a problem never seen, and has nothing to say with no outcomes", () => {
    expect(healthRead({ ...COUNTS, invalid: 0 })?.problems.map((problem) => problem.key)).not.toContain("invalid");
    expect(healthRead({ learned: 0, late: 0, duplicate: 0, unattributed: 0, invalid: 0 })).toBeNull();
  });
});

describe("semanticConsequence", () => {
  it("makes no version for a reword", () => {
    expect(semanticConsequence("reword", METRIC, LOOPS)).toMatchObject({
      title: "A new description makes no version.",
      loops: [],
      action: "Save",
    });
  });

  it("serves a minor to every loop, naming who keeps their cycle and who launches on it", () => {
    const { title, body, action } = semanticConsequence("same", METRIC, LOOPS);
    expect(title).toBe("Version 1.3: every loop serves it now.");
    expect(body).toBe(
      "Checkout headline, Payment button and Upsell banner keep their cycles and what they've learned; outcomes from now count under 1.3. Gift wrap launches on 1.3. Undo makes 1.4 with the old semantic.",
    );
    expect(action).toBe("Apply version 1.3");
  });

  it("starts a cycle on every live, committed or paused loop for a new measure", () => {
    const { title, loops, action } = semanticConsequence("new", METRIC, [...LOOPS, loop("Old banner", "retired")]);
    expect(title).toBe("Version 2.0 starts a new cycle on three loops.");
    expect(loops.map(({ loop: { name }, line }) => [name, line.split(":")[0]])).toEqual([
      ["Checkout headline", "A new cycle learns from scratch"],
      ["Payment button", "A new cycle starts and it stays committed"],
      ["Upsell banner", "A new cycle starts and it stays paused"],
      ["Gift wrap", "Launches on 2.0."],
    ]);
    expect(action).toBe("Apply version 2.0");
  });

  it("says when a new measure starts no cycle", () => {
    expect(semanticConsequence("new", METRIC, [loop("Gift wrap", "draft")]).title).toBe(
      "Version 2.0 starts no cycle: no loop decides with it yet.",
    );
  });
});

describe("windowConsequence", () => {
  it("names the minor and what open decisions keep", () => {
    const { title, body, action } = windowConsequence(METRIC, 43_200);
    expect(title).toBe("Version 1.3: decisions from now wait 12 hours.");
    expect(body).toContain("Open decisions keep their 24 hours");
    expect(action).toBe("Apply version 1.3");
  });
});

describe("deleteState", () => {
  it("lets a metric no loop uses go", () => {
    expect(deleteState([])).toEqual({ kind: "deletable" });
    expect(deleteLine({ kind: "deletable" }, "trial_started")).toBe("No loop has used trial_started, so it can be deleted.");
  });

  it("points a draft's metric at the draft", () => {
    const state = deleteState([loop("Gift wrap", "draft")]);
    expect(state.kind).toBe("draft");
    expect(deleteLine(state, "order_paid")).toBe(
      "Gift wrap, a draft, uses order_paid. Choose another metric for it, and this one can be deleted.",
    );
  });

  it("keeps a metric a loop has run with, naming the loop", () => {
    const state = deleteState(LOOPS);
    expect(state).toEqual({ kind: "stays", loop: LOOPS[0] });
    expect(deleteLine(state, "checkout_completed")).toMatch(/^Checkout headline has learned from checkout_completed/);
    expect(deleteLine({ kind: "stays", loop: null }, "x")).toMatch(/^A loop has learned from x/);
  });
});

function change(overrides: Partial<ChangeEntry>): ChangeEntry {
  return {
    id: "c1",
    kind: "metric.update",
    verb: "changed",
    at: "2026-10-05T10:00:00Z",
    status: "applied",
    who: { kind: "member", user_id: "u1", name: "Mustafa" },
    via: null,
    undoes_id: null,
    level: null,
    asked_at: null,
    decision: null,
    reason: null,
    note: null,
    evidence: null,
    request_id: null,
    target: { type: "metric", id: "m1", key: null, name: "checkout_completed" },
    before: null,
    after: null,
    pieces: [{ kind: "actor", actor: { kind: "member", name: "Mustafa", via: null } }],
    diff: [],
    undoable: true,
    not_undoable_reason: null,
    undone_by: null,
    count: 1,
    first_at: null,
    ids: ["c1"],
    ...overrides,
  } as ChangeEntry;
}

describe("versionEntries", () => {
  it("reads each version, and the reword between them as a tick that made none", () => {
    const reword = change({
      diff: [{ field: "semantic", before: "Payment confirmed on the sheet", after: "Payment confirmed on the payment sheet" }],
    });
    const versioned = change({ id: "c2", diff: [{ field: "metric version", before: "1.1", after: "1.2" }] });
    const entries = versionEntries(METRIC, [reword, versioned]);

    expect(entries.map((entry) => entry.title)).toEqual([
      "Mustafa changed the description",
      "Version 1.2 · now",
      "Version 1.1",
      "Version 1.0",
    ]);
    expect(entries[0]).toMatchObject({ kind: "tick", meta: "5 Oct · no new version" });
    expect(entries[1]).toMatchObject({
      current: true,
      meta: "4 Oct · Ada",
      reason: "Track checkout on the new payment sheet",
      lines: [
        "How the code sends it: “Order confirmation page shown” → “Payment confirmed on the payment sheet”",
        "Every loop served it at once.",
      ],
    });
    expect(entries[2].lines).toEqual(["Window 2 days → 24 hours.", "Every loop served it at once."]);
    expect(entries[3].lines).toEqual(["Created: a conversion, 2-day window, “Order confirmation page shown”"]);
  });

  it("says a major started cycles", () => {
    const major = { ...METRIC, versions: [{ ...METRIC.versions[0], version: "2.0" }, METRIC.versions[1]] };
    expect(versionEntries(major, [])[0].lines.at(-1)).toBe("Each loop using it started a new cycle.");
  });
});
