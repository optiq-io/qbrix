import { describe, expect, it } from "vitest";
import type { ContextSchema, DeliveryCondition } from "@/lib/api/types";
import { previewBody, previewRows, type PreviewRow } from "./preview";

const context: ContextSchema = [
  { type: "categorical", name: "device", values: ["desktop", "mobile"] },
  { type: "numeric", name: "basket", min: 0, max: 500 },
  { type: "boolean", name: "returning" },
];

function loopOf(audience: DeliveryCondition[], schema: ContextSchema | null = context) {
  return { context: schema, delivery: { audience, rollout: 100, schedule: { hours: null, starts_on: null, timezone: null } } };
}

const row = (name: string, value: string): PreviewRow => ({ id: name, name, value, prefilled: true });

describe("previewRows", () => {
  it("prefills each declared property from the context", () => {
    expect(previewRows(loopOf([])).map(({ name, value }) => [name, value])).toEqual([
      ["device", "desktop"],
      ["basket", "0"],
      ["returning", "true"],
    ]);
  });

  it("prefers a value that holds the audience, and appends undeclared audience properties once", () => {
    const rows = previewRows(
      loopOf([
        { property: "device", operator: "is", value: "mobile" },
        { property: "country", operator: "in", value: ["NL", "DE"] },
        { property: "country", operator: "is_not", value: "BE" },
      ]),
    );
    expect(rows.map(({ name, value }) => [name, value])).toEqual([
      ["device", "mobile"],
      ["basket", "0"],
      ["returning", "true"],
      ["country", "NL"],
    ]);
    expect(rows.every((candidate) => candidate.prefilled)).toBe(true);
  });

  it("leaves a property empty when no single value is known to hold its condition", () => {
    const rows = previewRows(loopOf([{ property: "device", operator: "is_not", value: "mobile" }]));
    expect(rows.find((candidate) => candidate.name === "device")?.value).toBe("");
  });

  it("has no rows for a loop with no context and everyone in its audience", () => {
    expect(previewRows(loopOf([], null))).toEqual([]);
  });
});

describe("previewBody", () => {
  it("types values by the declared type and drops empty ones", () => {
    const body = previewBody(" user_1 ", [row("device", "mobile"), row("basket", "42.5"), row("returning", "false"), row("plan", "")], loopOf([]));
    expect(body).toEqual({ unit: "user_1", properties: { device: "mobile", basket: 42.5, returning: false } });
  });

  it("sends a value that isn't its declared type as typed, so the engine learns it as its default", () => {
    expect(previewBody("u", [row("basket", "lots")], loopOf([])).properties).toEqual({ basket: "lots" });
  });

  it("types an undeclared property by the audience's value, else reads true and false", () => {
    const loop = loopOf([{ property: "age", operator: "gte", value: 18 }], null);
    const body = previewBody("u", [row("age", "21"), row("beta", "true"), row("zip", "1012")], loop);
    expect(body.properties).toEqual({ age: 21, beta: true, zip: "1012" });
  });

  it("skips a row without a name", () => {
    expect(previewBody("u", [row(" ", "x")], loopOf([])).properties).toEqual({});
  });
});
