import { describe, expect, it } from "vitest";
import type { Loop, LoopEditsPlan } from "@/lib/api/types";
import {
  activeEdits,
  editGroup,
  editId,
  editLine,
  editsBody,
  groupOf,
  planLine,
  refusalPart,
  refusalText,
  stagedOn,
  type StagedEdit,
} from "./edits";

const PAY = { id: "o1", key: "pay", name: "Pay in one tap", config: { headline: "Pay in one tap" } };
const RETURNS = { id: "o2", key: "returns", name: "Fewer returns", config: { headline: "Fewer returns" } };

const LOOP = {
  key: "checkout-headline",
  name: "Checkout headline",
  purpose: "Help mobile visitors finish checkout.",
  state: "live",
  owner: { id: "u1", name: "Mustafa" },
  metric: { id: "m1", name: "checkout_completed", type: "conversion", version: "3.0", semantic: "", window_seconds: 86400 },
  options: [PAY, RETURNS],
  fallback: "pay",
  cycle: { id: "c2", number: 2 },
  context: null,
  delivery: { audience: [], rollout: 100, schedule: { hours: null, starts_on: null, timezone: null } },
} as unknown as Loop;

const AUDIENCE: StagedEdit = {
  kind: "audience",
  conditions: [
    { id: "applied-0", property: "device", operator: "is", value: "mobile" },
    { id: "new-2", property: "country", operator: "in", value: "NL, DE, BE" },
  ],
};
const HOURS: StagedEdit = {
  kind: "schedule",
  schedule: { hours: { start: "08:00", end: "22:00" }, starts_on: null, timezone: "Europe/Amsterdam" },
};

const DRAFT = { ...LOOP, state: "draft", cycle: null } as Loop;

const add = (id: string, name: string, config = "{}", key: string | null = null): StagedEdit => ({
  kind: "option.add",
  row: { id, name, key, config },
});

describe("editsBody", () => {
  it("sends the whole option list, with removals and additions", () => {
    const built = editsBody(LOOP, [add("new-1", "Free returns, 60 days", '{ "headline": "Free returns" }'), { kind: "option.remove", key: "returns", name: "Fewer returns" }]);
    expect(built.body?.cycle?.options).toEqual([
      { name: "Pay in one tap", key: "pay", config: { headline: "Pay in one tap" } },
      { name: "Free returns, 60 days", key: "free-returns-60-days", config: { headline: "Free returns" } },
    ]);
  });

  it("generates a new key past the loop's own", () => {
    const built = editsBody(LOOP, [add("new-1", "Pay")]);
    expect(built.body?.cycle?.options?.at(-1)?.key).toBe("pay-2");
  });

  it("puts each edit in its part", () => {
    const built = editsBody(
      LOOP,
      [
        { kind: "purpose", purpose: "  Shorter.  " },
        { kind: "owner", owner: { id: "u2", name: "Ada" } },
        { kind: "metric", metric: { id: "m2", name: "order_paid" } },
        { kind: "fallback", option: "returns" },
      ],
      " because ",
    );
    expect(built.body).toEqual({
      brief: { purpose: "Shorter.", owner: "u2" },
      cycle: { metric: "m2" },
      delivery: { fallback: "returns" },
      reason: "because",
    });
  });

  it("names a new option's key as the fallback", () => {
    const built = editsBody(LOOP, [add("new-1", "Ships today"), { kind: "fallback", option: "new-1" }]);
    expect(built.body?.delivery).toEqual({ fallback: "ships-today" });
  });

  it("refuses a new option it can't send", () => {
    const built = editsBody(LOOP, [add("new-1", "", "not json", "pay")]);
    expect(built.errors?.["new-1"]).toEqual({
      name: "Every option needs a name.",
      key: "Another option has this key.",
      config: 'Use a JSON object, like { "headline": "Pay in one tap" }.',
    });
  });

  it("sends the delivery as one part, beside the fallback", () => {
    const built = editsBody(LOOP, [{ kind: "fallback", option: "returns" }, AUDIENCE, { kind: "rollout", rollout: 50 }, HOURS]);
    expect(built.body?.delivery).toEqual({
      fallback: "returns",
      audience: [
        { property: "device", operator: "is", value: "mobile" },
        { property: "country", operator: "in", value: ["NL", "DE", "BE"] },
      ],
      rollout: 50,
      schedule: { hours: { start: "08:00", end: "22:00" }, starts_on: null, timezone: "Europe/Amsterdam" },
    });
  });

  it("refuses a condition it can't send, by its row", () => {
    const built = editsBody(LOOP, [{ kind: "audience", conditions: [{ id: "new-1", property: " ", operator: "gt", value: "many" }] }]);
    expect(built.errors?.["new-1"]).toEqual({ property: "Name the property.", value: "Use a number." });
  });

  it("ignores a new row nobody typed into", () => {
    expect(editsBody(LOOP, [add("new-1", "", "")]).body).toEqual({});
    expect(activeEdits([add("new-1", "", "")])).toEqual([]);
  });
});

describe("stagedOn", () => {
  it("marks the delivery's tab, and the brief's for the fallback it also chooses", () => {
    expect(stagedOn("delivery", [AUDIENCE])).toBe(true);
    expect(stagedOn("brief", [AUDIENCE])).toBe(false);
    expect(stagedOn("brief", [{ kind: "fallback", option: "returns" }])).toBe(true);
    expect(stagedOn("delivery", [{ kind: "fallback", option: "returns" }])).toBe(true);
    expect(stagedOn("delivery", [{ kind: "purpose", purpose: "x" }])).toBe(false);
  });
});

describe("editId", () => {
  it("is one per field, and one per option", () => {
    expect(editId({ kind: "purpose", purpose: "x" })).toBe("purpose");
    expect(editId(add("new-1", "a"))).toBe("option.add:new-1");
    expect(editId({ kind: "option.remove", key: "pay", name: "Pay" })).toBe("option.remove:pay");
  });
});

describe("editLine", () => {
  it("reads as a change: verb, target, before and after", () => {
    expect(editLine(LOOP, [], { kind: "metric", metric: { id: "m2", name: "order_paid" } })).toEqual({
      verb: "Change metric",
      diff: [{ field: "metric", before: "checkout_completed", after: "order_paid" }],
    });
    const edits = [add("new-1", "Free returns, 60 days")];
    expect(editLine(LOOP, edits, edits[0])).toEqual({
      verb: "Add option",
      target: "Free returns, 60 days",
      diff: [{ field: "options", after: "free-returns-60-days" }],
    });
    expect(editLine(LOOP, [], { kind: "option.remove", key: "returns", name: "Fewer returns" }).diff).toEqual([
      { field: "options", before: "returns" },
    ]);
  });

  it("reads the delivery's parts before and after", () => {
    expect(editLine(LOOP, [AUDIENCE], AUDIENCE)).toEqual({
      verb: "Change audience",
      diff: [{ field: "audience", before: "everyone", after: "device is mobile and country in NL, DE, BE" }],
    });
    expect(editLine(LOOP, [], { kind: "rollout", rollout: 50 }).diff).toEqual([{ field: "rollout", before: "100%", after: "50%" }]);
    expect(editLine(LOOP, [HOURS], HOURS)).toEqual({
      verb: "Change schedule",
      diff: [{ field: "schedule", before: "always", after: "08:00–22:00 Europe/Amsterdam" }],
    });
  });

  it("names the fallback's options", () => {
    const edits: StagedEdit[] = [add("new-1", "Ships today"), { kind: "fallback", option: "new-1" }];
    expect(editLine(LOOP, edits, edits[1]).diff).toEqual([{ field: "fallback", before: "Pay in one tap", after: "Ships today" }]);
  });
});

const plan = (changes: [string, LoopEditsPlan["changes"][number]["parts"], boolean][], cycle: number | null): LoopEditsPlan => ({
  changes: changes.map(([kind, parts, undoable]) => ({ id: null, kind, parts, undoable })),
  cycle,
});

describe("planLine", () => {
  it("says the cycle alone, or with what else changes", () => {
    expect(planLine(plan([["cycle.start", ["cycle"], false]], 3), false)).toBe("Starts cycle 3, which learns from scratch");
    expect(
      planLine(plan([["cycle.start", ["cycle"], false], ["delivery.update", ["delivery"], true]], 3), false),
    ).toBe("Starts cycle 3 · changes the delivery");
  });

  it("says learning carries on when no cycle starts", () => {
    expect(planLine(plan([["delivery.update", ["delivery"], true]], null), false)).toBe(
      "Changes the delivery, and learning carries on",
    );
  });

  it("says a draft changes", () => {
    expect(planLine(plan([["brief.update", ["brief", "cycle"], true]], null), true)).toBe("Changes the draft");
  });
});

describe("groupOf", () => {
  const metric: StagedEdit = { kind: "metric", metric: { id: "m2", name: "order_paid" } };
  const purpose: StagedEdit = { kind: "purpose", purpose: "x" };
  const fallback: StagedEdit = { kind: "fallback", option: "returns" };

  it("follows the plan: the fallback rides in the cycle that starts", () => {
    const planned = plan([["brief.update", ["brief"], true], ["cycle.start", ["cycle", "delivery"], false]], 3);
    expect(groupOf(LOOP, planned, [], metric)).toBe("cycle");
    expect(groupOf(LOOP, planned, [], fallback)).toBe("cycle");
    expect(groupOf(LOOP, planned, [], purpose)).toBe("now");
  });

  it("keeps audience, rollout and schedule out of a cycle that starts", () => {
    const planned = plan([["cycle.start", ["cycle", "delivery"], false], ["delivery.update", ["delivery"], true]], 3);
    expect(groupOf(LOOP, planned, [], AUDIENCE)).toBe("now");
    expect(groupOf(LOOP, planned, [], HOURS)).toBe("now");
    expect(groupOf(LOOP, planned, [], fallback)).toBe("cycle");
  });

  it("works it out without a plan, as when the check refuses", () => {
    expect(groupOf(LOOP, undefined, [metric, fallback], fallback)).toBe("cycle");
    expect(groupOf(LOOP, undefined, [fallback], fallback)).toBe("now");
  });

  it("starts no cycle on a draft", () => {
    expect(groupOf(DRAFT, undefined, [metric], metric)).toBe("now");
  });
});

describe("editGroup", () => {
  it("names the cycle that starts and the one that stays readable", () => {
    expect(editGroup(LOOP, plan([["cycle.start", ["cycle"], false]], 3), "cycle")).toEqual({
      key: "cycle",
      mark: "cycle",
      title: "Cycle 3 starts",
      caption: "Learns from scratch; cycle 2 stays readable. Can't be undone.",
    });
  });

  it("says what applies now can be undone, from the plan", () => {
    expect(editGroup(LOOP, plan([["brief.update", ["brief"], true]], null), "now").caption).toBe("Can be undone from History.");
    expect(editGroup(DRAFT, undefined, "now").title).toBe("Applies to the draft");
  });
});

describe("refusalPart", () => {
  it("reads the part the detail starts with", () => {
    expect(refusalPart("cycle: Fewer returns is the fallback")).toBe("cycle");
    expect(refusalPart("delivery: rollout: must be 0 to 100")).toBe("delivery");
    expect(refusalPart("loop is retired")).toBeNull();
    expect(refusalText("cycle: a cycle needs two options")).toBe("Cycle: a cycle needs two options.");
  });
});

describe("engine and context edits", () => {
  const RUNNING = { ...LOOP, engine: "spinoza", cycle: { id: "c2", number: 2, engine: "spinoza:1", engine_version: "1.3", context: null } } as unknown as Loop;
  const STAY: StagedEdit = { kind: "engine", engine: "spinoza:1.3", version: "1.3" };
  const BURIDAN: StagedEdit = { kind: "engine", engine: "buridan:1", version: "1.0" };
  const DEVICE: StagedEdit = {
    kind: "context",
    rows: [{ id: "context:device", name: "device", type: "categorical", values: ["mobile", "desktop"], min: "", max: "" }],
  };

  it("sends the engine in the cycle and the context as the whole list", () => {
    expect(editsBody(RUNNING, [BURIDAN, DEVICE]).body).toEqual({
      cycle: { engine: "buridan:1" },
      context: { context: [{ type: "categorical", name: "device", values: ["mobile", "desktop"] }] },
    });
    expect(editsBody(RUNNING, [{ kind: "context", rows: [] }]).body).toEqual({ context: { context: null } });
  });

  it("keys a context row's errors by its id", () => {
    const blank: StagedEdit = { kind: "context", rows: [{ id: "context:plan", name: "plan", type: null, values: [], min: "", max: "" }] };
    expect(editsBody(RUNNING, [blank]).errors).toEqual({ "context:plan": { type: "Choose how the app sends it." } });
  });

  it("reads a version switch apart from another engine", () => {
    expect(editLine(RUNNING, [STAY], STAY)).toEqual({
      verb: "Change engine version",
      diff: [{ field: "engine version", before: "follows 1.x", after: "stays on 1.3" }],
    });
    expect(editLine(RUNNING, [BURIDAN], BURIDAN)).toEqual({
      verb: "Change engine",
      diff: [{ field: "engine", before: "spinoza 1.3", after: "buridan 1.0" }],
    });
    expect(editLine(RUNNING, [DEVICE], DEVICE)).toEqual({ verb: "Change context", diff: [{ field: "context", after: "device" }] });
  });

  it("groups by the plan: a version applies now, a context on Leibniz starts a cycle", () => {
    const version: LoopEditsPlan = { changes: [{ id: null, kind: "engine.version", parts: ["cycle"], undoable: true }], cycle: null };
    expect(groupOf(RUNNING, version, [STAY], STAY)).toBe("now");
    const leibniz: LoopEditsPlan = { changes: [{ id: null, kind: "context.update", parts: ["context"], undoable: false }], cycle: 3 };
    expect(groupOf(RUNNING, leibniz, [DEVICE], DEVICE)).toBe("cycle");
    const spinoza: LoopEditsPlan = { changes: [{ id: null, kind: "context.update", parts: ["context"], undoable: true }], cycle: null };
    expect(groupOf(RUNNING, spinoza, [DEVICE], DEVICE)).toBe("now");
    const rides: LoopEditsPlan = { changes: [{ id: null, kind: "cycle.start", parts: ["cycle", "context"], undoable: false }], cycle: 3 };
    expect(groupOf(RUNNING, rides, [DEVICE], DEVICE)).toBe("cycle");
  });

  it("groups without a plan the way the server routes", () => {
    expect(groupOf(RUNNING, undefined, [STAY], STAY)).toBe("now");
    expect(groupOf(RUNNING, undefined, [BURIDAN], BURIDAN)).toBe("cycle");
    const option = add("new-1", "Free returns");
    expect(groupOf(RUNNING, undefined, [STAY, option], STAY)).toBe("cycle");
    expect(groupOf(RUNNING, undefined, [DEVICE], DEVICE)).toBe("now");
  });

  it("names the engine version in the bar", () => {
    const version: LoopEditsPlan = { changes: [{ id: null, kind: "engine.version", parts: ["cycle"], undoable: true }], cycle: null };
    expect(planLine(version, false)).toBe("Changes the engine version, and learning carries on");
  });

  it("marks the brief", () => {
    expect(stagedOn("brief", [STAY])).toBe(true);
    expect(stagedOn("delivery", [DEVICE])).toBe(false);
  });
});
