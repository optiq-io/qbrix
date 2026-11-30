import { describe, expect, it } from "vitest";
import type { LoopContextRead } from "@/lib/api/types";
import { contextDiff, readOf, rowsOf, sameSchema, schemaOf, sentRow, WHOLE_CONTEXT } from "./context";

const DEVICE = { type: "categorical" as const, name: "device", values: ["mobile", "desktop"] };
const SEATS = { type: "numeric" as const, name: "seats", min: 1, max: 500 };
const RETURNING = { type: "boolean" as const, name: "returning" };

const READ: LoopContextRead = {
  context: [DEVICE, RETURNING],
  learns_from_context: false,
  since: "2026-11-29T12:00:00Z",
  decisions: 12480,
  properties: [
    { name: "device", type: "categorical", arrived: 12480, readable: 12312, last_value: "mobile" },
    { name: "returning", type: "boolean", arrived: 0, readable: 0, last_value: null },
  ],
  undeclared: [{ name: "plan", arrived: 8210 }],
};

describe("schemaOf", () => {
  it("round-trips a declared schema", () => {
    expect(schemaOf(rowsOf([DEVICE, SEATS, RETURNING]))).toEqual({ context: [DEVICE, SEATS, RETURNING] });
  });

  it("declares none when nothing is ticked", () => {
    expect(schemaOf([])).toEqual({ context: null });
  });

  it("says what each row still needs", () => {
    const rows = [
      sentRow("plan"),
      { ...sentRow("seats"), type: "numeric" as const, min: "10", max: "1" },
      { ...sentRow("device"), type: "categorical" as const, values: ["a", "a"] },
      { ...sentRow("device"), id: "new-1", type: "boolean" as const },
    ];
    expect(schemaOf(rows).errors).toEqual({
      "context:plan": { type: "Choose how the app sends it." },
      "context:seats": { range: "The lowest value must be below the highest." },
      "context:device": { values: "Each value once." },
      "new-1": { name: "Another property has this name." },
    });
  });

  it("refuses a context wider than the engine takes", () => {
    const wide = { ...sentRow("country"), type: "categorical" as const, values: Array.from({ length: 70 }, (_, at) => `c${at}`) };
    expect(schemaOf([wide]).errors?.[WHOLE_CONTEXT]?.width).toMatch(/72 slots, above the limit of 64/);
  });
});

describe("sameSchema", () => {
  it("treats none and an empty list alike", () => {
    expect(sameSchema(null, [])).toBe(true);
    expect(sameSchema([DEVICE], [{ ...DEVICE, values: ["mobile"] }])).toBe(false);
  });

  it("doesn't mind the order the fields come in", () => {
    expect(sameSchema([{ name: "device", type: "categorical", values: ["mobile", "desktop"] }], [DEVICE])).toBe(true);
  });
});

describe("contextDiff", () => {
  it("is one chip per property declared, dropped or redeclared", () => {
    expect(contextDiff([DEVICE, RETURNING], [{ ...DEVICE, values: ["mobile", "desktop", "tablet"] }, SEATS])).toEqual([
      { field: "device", before: "mobile, desktop", after: "mobile, desktop, tablet" },
      { field: "context", after: "seats" },
      { field: "context", before: "returning" },
    ]);
  });
});

describe("readOf", () => {
  it("reads what the last day's decisions carried", () => {
    expect(readOf("device", true, READ)).toEqual({ text: "12,480 · 168 unreadable", tone: "ok" });
    expect(readOf("returning", true, READ)).toEqual({ text: "Not arriving", tone: "part" });
    expect(readOf("plan", false, READ)).toEqual({ text: "8,210 · not declared", tone: "none" });
    expect(readOf("plan", true, READ)).toEqual({ text: "8,210", tone: "ok" });
    expect(readOf("device", true, null)).toEqual({ text: "nothing sent yet", tone: "none" });
  });
});
