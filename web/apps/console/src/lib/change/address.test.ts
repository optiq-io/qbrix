import { describe, expect, it } from "vitest";
import type { ChangeEntry } from "@/lib/api/types";
import { appliedAddress } from "./address";

function entry(overrides: Partial<ChangeEntry>): ChangeEntry {
  return {
    id: "c1",
    kind: "loop.launch",
    status: "applied",
    target: { type: "loop", id: "l1", key: "checkout-headline", name: "Checkout headline" },
    ...overrides,
  } as ChangeEntry;
}

describe("appliedAddress", () => {
  it("opens an applied or undone loop change in the loop's history", () => {
    expect(appliedAddress(entry({}))).toBe("/loops/checkout-headline/history?change=c1");
    expect(appliedAddress(entry({ status: "undone", kind: "loop.rename" }))).toBe(
      "/loops/checkout-headline/history?change=c1",
    );
  });

  it("opens an applied metric change on the metric's page", () => {
    const metric = entry({ kind: "metric.update", target: { type: "metric", id: "m1", key: null, name: "purchase" } });
    expect(appliedAddress(metric)).toBe("/metrics/purchase?change=c1");
  });

  it("keeps a waiting or declined change on its own page, to be answered or read", () => {
    expect(appliedAddress(entry({ status: "waiting" }))).toBeNull();
    expect(appliedAddress(entry({ status: "declined" }))).toBeNull();
  });

  it("keeps a deletion and a change to a connection's levels on their own page", () => {
    expect(appliedAddress(entry({ kind: "loop.delete" }))).toBeNull();
    expect(appliedAddress(entry({ kind: "metric.delete", target: { type: "metric", id: "m1", key: null, name: "purchase" } }))).toBeNull();
    expect(
      appliedAddress(entry({ kind: "connection.levels", target: { type: "connection", id: "k1", key: null, name: null } })),
    ).toBeNull();
  });
});
