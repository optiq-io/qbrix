import { describe, expect, it } from "vitest";
import type { Alert, ChangeEntry, LoopListItem, LoopMilestone, WeekSummary } from "@/lib/api/types";
import { happened, weekShare } from "./happened";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const ME = { id: "u1", role: "member" };

function change(id: string, at: string, overrides: Partial<ChangeEntry> = {}): ChangeEntry {
  return {
    id,
    kind: "loop.edit",
    verb: "narrowed the audience of",
    at,
    status: "applied",
    who: { kind: "member", user_id: "u2", name: "Ada" },
    via: null,
    undoes_id: null,
    level: null,
    asked_at: null,
    decision: null,
    reason: null,
    note: null,
    evidence: null,
    request_id: null,
    target: { type: "loop", id: "l1", key: "checkout", name: "Checkout headline" },
    before: null,
    after: null,
    pieces: [
      { kind: "actor", actor: { kind: "member", name: "Ada", on_behalf_of: null, via: null }, text: null, name: null },
      { kind: "text", text: " narrowed the audience", name: null, actor: null },
    ],
    diff: [],
    undoable: true,
    not_undoable_reason: null,
    undone_by: null,
    count: 1,
    first_at: at,
    ids: [id],
    ...overrides,
  };
}

function ask(id: string, diff: ChangeEntry["diff"] = []): ChangeEntry {
  return change(id, "2026-12-10T10:00:00Z", {
    status: "waiting",
    who: { kind: "member", user_id: "u1", name: "Mustafa" },
    via: { connection_id: "c", client: "Claude Code" },
    asked_at: "2026-12-10T10:00:00Z",
    diff,
  });
}

function alert(id: string, evidenceSignal: string): Alert {
  return {
    id,
    signal: evidenceSignal === "decision_errors" ? "decision_errors" : "outcomes_stopped",
    opened_at: "2026-12-10T03:12:00Z",
    resolved_at: null,
    resolution: null,
    resolved_by: null,
    loop: { id: "l2", key: "search", name: "Search ranking" },
    cycle_id: null,
    evidence: { signal: evidenceSignal } as Alert["evidence"],
    pieces: [{ kind: "text", text: "qbrix paused Search ranking.", name: null }],
  };
}

const milestone: LoopMilestone = {
  id: "m1",
  kind: "first_window_sealed",
  at: "2026-12-09T09:00:00Z",
  first_at: null,
  count: 1,
  loop: { id: "l3", key: "onboarding", name: "Onboarding steps" },
  cycle_id: null,
  source: "qbrix",
  pieces: [{ kind: "text", text: "First window sealed", name: null }],
  diff: [],
};

describe("happened", () => {
  it("puts the open alert first, then asks, then everything else newest first", () => {
    const feed = happened(
      {
        recent: [change("old", "2026-12-08T10:00:00Z"), change("new", "2026-12-10T08:00:00Z")],
        alerts: [alert("a1", "decision_errors")],
        asks: [ask("ask1")],
        milestones: [milestone],
      },
      ME,
      NOW,
    );
    expect(feed.map((item) => item.key)).toEqual(["a1", "ask1", "new", "m1", "old"]);
  });

  it("offers Resume only for a safety pause", () => {
    const [pause] = happened({ recent: [], alerts: [alert("a1", "decision_errors")], asks: [], milestones: [] }, ME, NOW);
    const [warning] = happened({ recent: [], alerts: [alert("a2", "outcomes_stopped")], asks: [], milestones: [] }, ME, NOW);
    expect(pause).toMatchObject({ kind: "alert", resumable: true });
    expect(warning).toMatchObject({ kind: "alert", resumable: false });
  });

  it("approves in place only when the sentence is the whole consequence", () => {
    const cycle = [{ field: "cycle", before: "2", after: "3" }];
    const feed = happened({ recent: [], alerts: [], asks: [ask("plain"), ask("cycle", cycle)], milestones: [] }, ME, NOW);
    expect(feed.map((item) => item.kind === "ask" && item.inline)).toEqual([true, false]);
  });

  it("never approves in place for someone the connection doesn't act for", () => {
    const [item] = happened({ recent: [], alerts: [], asks: [ask("plain")] , milestones: [] }, { id: "other", role: "member" }, NOW);
    expect(item).toMatchObject({ kind: "ask", inline: false });
  });

  it("leaves out waiting changes already shown as asks, and qbrix's own pause", () => {
    const own = change("pause", "2026-12-10T03:12:00Z", {
      kind: "loop.pause",
      pieces: [{ kind: "actor", actor: { kind: "qbrix", name: null, on_behalf_of: null, via: null }, text: null, name: null }],
    });
    const feed = happened({ recent: [ask("ask1"), own], alerts: [], asks: [ask("ask1")], milestones: [] }, ME, NOW);
    expect(feed.map((item) => item.key)).toEqual(["ask1"]);
  });

  it("keeps the newest twenty lines", () => {
    const recent = Array.from({ length: 30 }, (_, at) => change(`c${at}`, new Date(NOW - at * 60_000).toISOString()));
    const feed = happened({ recent, alerts: [], asks: [], milestones: [] }, ME, NOW);
    expect(feed).toHaveLength(20);
    expect(feed[0].key).toBe("c0");
  });
});

describe("weekShare", () => {
  const loop = {
    id: "l1",
    options: [
      { id: "1", key: "a", name: "A" },
      { id: "2", key: "b", name: "B" },
    ],
    results: { share: [{ key: "a", share: 0.44 }, { key: "b", share: 0.56 }], lift: null, early: false, decisions_per_second: 0 },
  } as unknown as LoopListItem;
  const at = (share: number[]) => ({
    at: "2026-12-07T00:00:00Z",
    cycle: 1,
    options: [
      { key: "a", name: "A", share: share[0] },
      { key: "b", name: "B", share: share[1] },
    ],
  });

  it("reads the leading option's share then and now", () => {
    const summary = { since: "", until: "", loops: [{ id: "l1", key: "l1", share: { then: at([0.4, 0.6]), now: at([0.44, 0.56]) } }] } as WeekSummary;
    expect(weekShare(loop, summary)).toEqual({ since: Date.parse("2026-12-07T00:00:00Z"), then: 0.6, now: 0.56 });
  });

  it("is absent while the loop has no week behind it", () => {
    const summary = { since: "", until: "", loops: [{ id: "l1", key: "l1", share: { then: null, now: at([0.4, 0.6]) } }] } as WeekSummary;
    expect(weekShare(loop, summary)).toBeNull();
    expect(weekShare(loop, undefined)).toBeNull();
  });
});
