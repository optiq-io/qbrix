import { describe, expect, it } from "vitest";
import type { ChangeEntry, LoopMilestone } from "@/lib/api/types";
import { changeDiff, milestoneToHeaderEvent, toChangeData, toHeaderEvent, toPin, toRailEntry } from "./event";

const NOW = new Date(2026, 9, 30, 9, 41).getTime();
const AT = new Date(2026, 9, 4, 14, 2);

function entry(overrides: Partial<ChangeEntry> = {}): ChangeEntry {
  return {
    id: "c1",
    kind: "loop.rename",
    target: { type: "loop", id: "l1", key: "l1", name: "L1" },
    at: AT.toISOString(),
    status: "applied",
    who: { kind: "member", user_id: "u1", name: "Ada" },
    via: null,
    undoes_id: null,
    level: null,
    asked_at: null,
    decision: null,
    before: null,
    after: null,
    reason: "reads better",
    evidence: null,
    pieces: [
      {
        kind: "actor",
        actor: { kind: "connection", name: "Claude Code", on_behalf_of: "Ada", via: null },
        text: null,
        name: null,
      },
      { kind: "text", actor: null, text: " renamed ", name: null },
      { kind: "loop", actor: null, text: null, name: "Checkout headline" },
      { kind: "text", actor: null, text: ".", name: null },
    ],
    diff: [{ field: "name", before: "Old", after: "Checkout headline" }],
    undone_by: null,
    verb: "changed",
    request_id: null,
    undoable: true,
    not_undoable_reason: null,
    note: null,
    ids: [],
    count: 1,
    first_at: AT.toISOString(),
    ...overrides,
  };
}

describe("toHeaderEvent", () => {
  it("pins an alert, with its reason as context and no chips", () => {
    const event = toHeaderEvent(entry(), true);
    expect(event).toMatchObject({ alert: true, context: "reads better", diff: [] });
    expect(event.reason).toBeUndefined();
  });

  it("isn't an alert unless asked", () => {
    const event = toHeaderEvent(entry());
    expect(event.alert).toBeUndefined();
    expect(event.context).toBeUndefined();
  });

  it("keeps the sentence's order and maps the actor", () => {
    const event = toHeaderEvent(entry());
    expect(event.pieces[0]).toEqual({
      kind: "actor",
      actor: { kind: "connection", name: "Claude Code", onBehalfOf: "Ada" },
    });
    expect(event.pieces.slice(1)).toEqual([
      { kind: "text", text: " renamed " },
      { kind: "loop", name: "Checkout headline" },
      { kind: "text", text: "." },
    ]);
    expect(event.source).toBe("Claude Code");
    expect(event.firstAt).toBeUndefined();
  });

  it("marks a fold with when it began", () => {
    const first = new Date(2026, 9, 4, 14, 0);
    expect(toHeaderEvent(entry({ count: 3, first_at: first.toISOString() })).firstAt).toBe(first.getTime());
  });
});

describe("toChangeData", () => {
  it("splits the sentence into who, verb and target", () => {
    const change = toChangeData(entry(), NOW);
    expect(change.verb).toBe("renamed");
    expect(change.target).toEqual({ kind: "loop", name: "Checkout headline" });
    expect(change.time).toBe("14:02");
  });

  it("names who undid it", () => {
    const undone = entry({ undone_by: { id: "c2", who: { kind: "member", name: "Sam" }, at: AT.toISOString() } });
    expect(toChangeData(undone, NOW).tag).toEqual({ label: "Undone by Sam" });
  });

  it("carries a note's text as its own, apart from any reason", () => {
    const note = toChangeData(entry({ kind: "note.add", note: "Copy is frozen until the 20th", reason: null }), NOW);
    expect(note.note).toBe("Copy is frozen until the 20th");
    expect(note.reason).toBeUndefined();
  });
});

describe("toRailEntry", () => {
  it("is live from the cycle's start and sealed before it", () => {
    expect(toRailEntry(entry(), AT.getTime(), NOW).state).toBe("live");
    expect(toRailEntry(entry(), AT.getTime() + 1, NOW).state).toBe("sealed");
  });

  it("reads a date, or the time for today", () => {
    expect(toRailEntry(entry(), 0, NOW).at).toBe("4 Oct");
    expect(toRailEntry(entry(), 0, AT.getTime()).at).toBe("14:02");
  });

  it("ends at the creation and marks a pause", () => {
    expect(toRailEntry(entry({ kind: "loop.create" }), 0, NOW).kind).toBe("origin");
    expect(toRailEntry(entry({ kind: "loop.pause" }), 0, NOW).kind).toBe("pause");
  });
});

describe("toPin", () => {
  it("reads the sentence, then what moved and when", () => {
    const pin = toPin(entry());
    expect(pin.title).toBe("Claude Code renamed Checkout headline.");
    expect(pin.detail).toBe("Old → Checkout headline  ·  4 Oct");
    expect(pin.at).toBe(AT.getTime());
  });
});

describe("milestoneToHeaderEvent", () => {
  const event: LoopMilestone = {
    id: "leader:c:1",
    kind: "loop.leader_changed",
    at: AT.toISOString(),
    first_at: null,
    count: 1,
    loop: { id: "l", key: "l", name: "L" },
    cycle_id: "c",
    source: "qbrix",
    pieces: [
      { kind: "option", text: null, name: "Pay in one tap" },
      { kind: "text", text: " took the lead from ", name: null },
      { kind: "option", text: null, name: "Ships today" },
      { kind: "text", text: ".", name: null },
    ],
    diff: [{ field: "leader", before: null, after: "Pay in one tap" }],
  };

  it("reads its sentence, source and change, and is never an alert", () => {
    const read = milestoneToHeaderEvent(event);
    expect(read.pieces[0]).toEqual({ kind: "option", name: "Pay in one tap" });
    expect(read.pieces[1]).toEqual({ kind: "text", text: " took the lead from " });
    expect(read.source).toBe("qbrix");
    expect(read.diff).toEqual([{ field: "leader", before: undefined, after: "Pay in one tap" }]);
    expect(read.alert).toBeUndefined();
    expect(read.at).toBe(AT.getTime());
  });
});

describe("changeDiff", () => {
  it("reads a connection's levels by their labels", () => {
    const levels = entry({
      kind: "connection.levels",
      diff: [{ field: "loop.launch", before: "ask", after: "notify" }],
    });
    expect(changeDiff(levels)).toEqual([{ field: "Launch a loop", before: "asks first", after: "tells you" }]);
    expect(toHeaderEvent(levels).diff).toEqual([{ field: "Launch a loop", before: "asks first", after: "tells you" }]);
  });

  it("leaves every other kind's fields as served", () => {
    expect(changeDiff(entry())).toEqual([{ field: "name", before: "Old", after: "Checkout headline" }]);
  });
});
