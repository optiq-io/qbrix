import { describe, expect, it } from "vitest";
import type { ContextSchema } from "@/lib/api/types";
import {
  ALWAYS,
  audienceLine,
  conditionsOf,
  MAX_LIST_VALUES,
  rowsOf,
  sameAudience,
  sameSchedule,
  scheduleLine,
  type ConditionRow,
} from "./delivery";

const row = (property: string, operator: ConditionRow["operator"], value: string, id = "r1"): ConditionRow => ({
  id,
  property,
  operator,
  value,
});

const SCHEMA: ContextSchema = [
  { type: "numeric", name: "basket", min: 0, max: 500 },
  { type: "boolean", name: "returning" },
  { type: "categorical", name: "zip", values: ["1011", "1012"] },
];

describe("conditionsOf", () => {
  it("types a declared property from the context schema", () => {
    expect(
      conditionsOf([row("basket", "is", "40", "a"), row("returning", "is", "true", "b"), row("zip", "is", "1011", "c")], SCHEMA)
        .audience,
    ).toEqual([
      { property: "basket", operator: "is", value: 40 },
      { property: "returning", operator: "is", value: true },
      { property: "zip", operator: "is", value: "1011" },
    ]);
  });

  it("makes an undeclared property a number only where the operator compares", () => {
    expect(conditionsOf([row("age", "gte", "18", "a"), row("plan", "is", "42", "b")], null).audience).toEqual([
      { property: "age", operator: "gte", value: 18 },
      { property: "plan", operator: "is", value: "42" },
    ]);
  });

  it("splits a list on commas", () => {
    expect(conditionsOf([row("country", "not_in", " NL,DE , ,BE ")], null).audience).toEqual([
      { property: "country", operator: "not_in", value: ["NL", "DE", "BE"] },
    ]);
  });

  it("refuses what the server would", () => {
    expect(conditionsOf([row("", "is", "")], null).errors).toEqual({ r1: { property: "Name the property.", value: "Give a value." } });
    expect(conditionsOf([row("basket", "is", "lots")], SCHEMA).errors?.r1.value).toBe("Use a number.");
    expect(conditionsOf([row("returning", "is", "yes")], SCHEMA).errors?.r1.value).toBe("Use true or false.");
    expect(conditionsOf([row("country", "in", " , ")], null).errors?.r1.value).toBe("Give at least one value, like NL, DE, BE.");
    const many = Array.from({ length: MAX_LIST_VALUES + 1 }, (_, at) => `c${at}`).join(",");
    expect(conditionsOf([row("country", "in", many)], null).errors?.r1.value).toBe(`At most ${MAX_LIST_VALUES} values.`);
  });

  it("round-trips the rows it reads", () => {
    const audience = [
      { property: "device", operator: "is" as const, value: "mobile" },
      { property: "country", operator: "in" as const, value: ["NL", "DE"] },
      { property: "basket", operator: "gt" as const, value: 40 },
    ];
    const rows = rowsOf(audience, (at) => `applied-${at}`);
    expect(rows[1]).toEqual({ id: "applied-1", property: "country", operator: "in", value: "NL, DE" });
    expect(sameAudience(conditionsOf(rows, null).audience ?? [], audience)).toBe(true);
  });
});

describe("summaries", () => {
  it("reads the audience as conditions that all hold", () => {
    expect(audienceLine([])).toBe("everyone");
    expect(
      audienceLine([
        { property: "device", operator: "is", value: "mobile" },
        { property: "country", operator: "not_contains", value: "N" },
      ]),
    ).toBe("device is mobile and country doesn't contain N");
  });

  it("reads the schedule", () => {
    expect(scheduleLine(ALWAYS)).toBe("always");
    expect(scheduleLine({ hours: { start: "08:00", end: "22:00" }, starts_on: "2026-12-01", timezone: "Europe/Amsterdam" })).toBe(
      "08:00–22:00 Europe/Amsterdam from 1 Dec 2026",
    );
  });

  it("treats every always-on schedule as the same, whatever its timezone", () => {
    expect(sameSchedule({ ...ALWAYS, timezone: "UTC" }, ALWAYS)).toBe(true);
    expect(sameSchedule({ hours: { start: "08:00", end: "22:00" }, starts_on: null, timezone: "UTC" }, ALWAYS)).toBe(false);
  });
});
