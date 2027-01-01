import { describe, expect, it } from "vitest";
import type { ChangeEntry, LoopResults } from "@/lib/api/types";
import { answerTag, approveLabel, askedHint, canAnswer, cycleShift, newOptions, raiseLine, toChangePage, toChangeResult } from "./answer";

const NOW = new Date(2026, 10, 30, 12, 0).getTime();
const TODAY = (hour: number, minute: number) => new Date(2026, 10, 30, hour, minute).toISOString();

const BEFORE = {
  cycle: { number: 2 },
  options: [
    { key: "start_free", name: "Start free", config: { cta: "Start free" } },
    { key: "talk_to_sales", name: "Talk to sales", config: { cta: "Talk to sales" } },
  ],
};
const AFTER = {
  cycle: { number: 3 },
  options: [...BEFORE.options, { key: "annual_first", name: "Annual first", config: { cta: "Start annual, save 20%" } }],
};

function waiting(overrides: Partial<ChangeEntry> = {}): ChangeEntry {
  return {
    id: "c1",
    kind: "cycle.start",
    verb: "asks to start a new cycle of",
    at: TODAY(10, 14),
    status: "waiting",
    who: { kind: "member", user_id: "mustafa", name: "Mustafa" },
    via: { connection_id: "conn", client: "Claude Code" },
    undoes_id: null,
    level: "ask",
    asked_at: TODAY(10, 14),
    decision: null,
    reason: "Annual plans closed better.",
    note: null,
    evidence: null,
    request_id: null,
    target: { type: "loop", id: "l1", key: "pricing-cta", name: "Pricing page CTA" },
    before: BEFORE,
    after: AFTER,
    pieces: [
      { kind: "actor", actor: { kind: "connection", name: "Claude Code", on_behalf_of: "Mustafa", via: null }, text: null, name: null },
      { kind: "text", actor: null, text: " asks to start a new cycle of ", name: null },
      { kind: "loop", actor: null, text: null, name: "Pricing page CTA" },
      { kind: "text", actor: null, text: ".", name: null },
    ],
    diff: [
      { field: "cycle", before: "2", after: "3" },
      { field: "option", before: null, after: "Annual first" },
    ],
    undoable: false,
    not_undoable_reason: null,
    undone_by: null,
    count: 1,
    first_at: TODAY(10, 14),
    ids: ["c1"],
    ...overrides,
  };
}

const MUSTAFA = { id: "mustafa", role: "member" };
const ADA = { id: "ada", role: "admin" };

describe("canAnswer", () => {
  it("lets only the connection's own person answer a waiting change", () => {
    expect(canAnswer(waiting(), MUSTAFA)).toBe(true);
    expect(canAnswer(waiting(), ADA)).toBe(false);
  });

  it("never lets a viewer answer, even their own", () => {
    expect(canAnswer(waiting(), { id: "mustafa", role: "viewer" })).toBe(false);
  });

  it("has nothing to answer once answered, or without a connection", () => {
    expect(canAnswer(waiting({ status: "declined" }), MUSTAFA)).toBe(false);
    expect(canAnswer(waiting({ via: null }), MUSTAFA)).toBe(false);
  });
});

describe("toChangePage", () => {
  it("waits on you, saying when it was asked", () => {
    const page = toChangePage(waiting(), MUSTAFA, NOW);
    expect(page.status).toEqual({ state: "new", label: "Waiting on you" });
    expect(page.context).toBe("asked at 10:14");
    expect(page.asked).toBe("waiting");
    expect(page.waitingOn).toBeUndefined();
  });

  it("names whose answer it waits on for anyone else", () => {
    const page = toChangePage(waiting(), ADA, NOW);
    expect(page.status).toEqual({ label: "Waiting on Mustafa" });
    expect(page.waitingOn).toBe("Mustafa");
  });

  it("says who approved it, where and when", () => {
    const entry = waiting({
      status: "applied",
      verb: "started a new cycle of",
      decision: { answer: "approved", who: { kind: "member", user_id: "mustafa", name: "Mustafa" }, at: TODAY(10, 31), where: "qbrix", reason: null },
    });
    const page = toChangePage(entry, MUSTAFA, NOW);
    expect(page.status).toEqual({ state: "ok", label: "Applied" });
    expect(page.context).toBe("approved at 10:31");
    expect(page.tag).toEqual({ label: "Approved by Mustafa in qbrix · 10:31" });
    expect(page.asked).toBeUndefined();
  });

  it("keeps the decliner's reason", () => {
    const entry = waiting({
      status: "declined",
      decision: { answer: "declined", who: { kind: "member", user_id: "mustafa", name: "Mustafa" }, at: TODAY(10, 31), where: "qbrix", reason: "Not this quarter." },
    });
    const page = toChangePage(entry, MUSTAFA, NOW);
    expect(page.status).toEqual({ label: "Declined" });
    expect(page.asked).toBe("declined");
    expect(page.declineReason).toBe("Not this quarter.");
    expect(page.tag).toEqual({ label: "Declined by Mustafa in qbrix · 10:31" });
  });
});

describe("toChangeResult", () => {
  const decision = (answer: "approved" | "declined", reason: string | null) => ({
    answer,
    who: { kind: "member" as const, user_id: "mustafa", name: "Mustafa" },
    at: TODAY(10, 31),
    where: "qbrix",
    reason,
  });

  it("keeps the asker's reason once approved", () => {
    const entry = waiting({ status: "applied", reason: "Annual plans closed better.", decision: decision("approved", null) });
    expect(toChangeResult(entry, toChangePage(entry, MUSTAFA, NOW)).reason).toBe("Annual plans closed better.");
  });

  it("keeps only the decliner's reason once declined", () => {
    const entry = waiting({ status: "declined", reason: "Annual plans closed better.", decision: decision("declined", "Not this quarter.") });
    const result = toChangeResult(entry, toChangePage(entry, MUSTAFA, NOW));
    expect(result.reason).toBeUndefined();
    expect(result.declineReason).toBe("Not this quarter.");
  });
});

describe("answerTag", () => {
  it("is absent until a change is answered", () => {
    expect(answerTag(waiting(), NOW)).toBeUndefined();
  });
});

describe("approveLabel", () => {
  it("names the cycle a change starts", () => {
    expect(approveLabel(waiting())).toBe("Approve and start cycle 3");
  });

  it("otherwise reads the change's own verb", () => {
    expect(approveLabel(waiting({ kind: "loop.launch", verb: "asks to launch", diff: [] }))).toBe("Approve and launch");
    expect(approveLabel(waiting({ kind: "delivery.update", verb: "asks to change the delivery of", diff: [] }))).toBe(
      "Approve and change the delivery",
    );
  });
});

describe("raiseLine", () => {
  it("names each level approving raises", () => {
    expect(raiseLine("Claude Code", ["cycle.control", "loop.launch"])).toBe(
      "From now on, let your Claude Code connection use cycle controls and launch loops and tell you after",
    );
  });

  it("names the connection and what it may then do on its own", () => {
    expect(raiseLine("Claude Code", ["cycle.start"])).toBe(
      "From now on, let your Claude Code connection start cycles and tell you after",
    );
  });

  it("offers nothing for a kind without a level", () => {
    expect(raiseLine("Claude Code", ["loop.delete"])).toBeNull();
  });
});

describe("askedHint", () => {
  it("counts the asks and the approvals", () => {
    expect(askedHint({ kind: "cycle.start", raises: [], count: 2, approved: 1, since: "" })).toBe("Asked 2 times this month; you approved 1.");
    expect(askedHint({ kind: "cycle.start", raises: [], count: 1, approved: 0, since: "" })).toBe("Asked 1 time this month; you approved 0.");
  });
});

describe("newOptions", () => {
  it("lists the options the change adds, as the app receives them", () => {
    expect(newOptions(waiting())).toEqual([{ key: "annual_first", name: "Annual first", config: '{"cta":"Start annual, save 20%"}' }]);
  });

  it("is empty when nothing is added", () => {
    expect(newOptions(waiting({ after: BEFORE }))).toEqual([]);
  });
});

describe("cycleShift", () => {
  const results = {
    cycle: { started_at: new Date(2026, 8, 22).toISOString() },
    share: { options: [{ key: "start_free", share: 0.52 }, { key: "talk_to_sales", share: 0.48 }] },
  } as unknown as LoopResults;

  it("starts the next cycle at its set chances when it asks with them", () => {
    const options = { start_free: 70, talk_to_sales: 20, annual_first: 10 };
    const shift = cycleShift(waiting({ after: { ...AFTER, cycle: { number: 3, controls: { chances: { options } } } } }), results);
    expect(shift?.after.rows.map((row) => row.share)).toEqual([0.7, 0.2, 0.1]);
  });

  it("puts the share now beside the next cycle's even start", () => {
    const shift = cycleShift(waiting(), results);
    expect(shift?.now).toEqual({
      cycle: "2",
      since: "22 Sep",
      rows: [
        { key: "start_free", name: "Start free", share: 0.52 },
        { key: "talk_to_sales", name: "Talk to sales", share: 0.48 },
      ],
    });
    expect(shift?.after.cycle).toBe("3");
    expect(shift?.after.rows.map((row) => [row.key, row.added])).toEqual([
      ["start_free", false],
      ["talk_to_sales", false],
      ["annual_first", true],
    ]);
    expect(shift?.after.rows[0].share).toBeCloseTo(1 / 3);
  });

  it("is absent for a change that starts no cycle", () => {
    expect(cycleShift(waiting({ diff: [] }), results)).toBeNull();
  });

  it("shows a dash's worth of share while the loop has none", () => {
    expect(cycleShift(waiting(), null)?.now.rows[0].share).toBeNull();
  });
});
