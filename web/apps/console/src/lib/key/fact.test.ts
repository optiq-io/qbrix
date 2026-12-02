import { describe, expect, it } from "vitest";
import type { Key } from "@/lib/api/types";
import { dated, labelRefusal, perEnvironment } from "./fact";

const NOW = Date.parse("2026-12-02T15:00:00");

function key(overrides: Partial<Key>): Key {
  return { id: "k1", app: "checkout-web", environment: "production", created_at: "2026-10-02T09:00:00", ...overrides };
}

describe("perEnvironment", () => {
  it("counts each environment, most first, ties in list order", () => {
    const list = ["staging", "production", "development", "production"].map((environment) => key({ environment }));
    expect(perEnvironment(list)).toEqual([
      { environment: "production", count: 2 },
      { environment: "staging", count: 1 },
      { environment: "development", count: 1 },
    ]);
  });
});

describe("dated", () => {
  it("says when a key was made", () => {
    expect(dated(key({}), NOW)).toEqual({ main: "2 Oct" });
  });

  it("adds the year when it isn't this one", () => {
    expect(dated(key({ created_at: "2025-10-02T09:00:00" }), NOW)).toEqual({ main: "2 Oct 2025" });
  });

  it("says just now for the first minute, even ahead of a clock that ticks by the minute", () => {
    expect(dated(key({ created_at: "2026-12-02T15:00:30" }), NOW)).toEqual({ main: "Just now" });
  });

  it("leads a rotated key with its rotation", () => {
    expect(dated(key({ rotated_at: "2026-11-28T09:00:00" }), NOW)).toEqual({
      main: "Rotated 28 Nov",
      under: "Created 2 Oct",
    });
    expect(dated(key({ rotated_at: "2026-12-02T14:59:30" }), NOW).main).toBe("Rotated just now");
  });
});

describe("labelRefusal", () => {
  it("accepts 1 to 40 characters once trimmed", () => {
    expect(labelRefusal(`  ${"a".repeat(40)}  `, "app")).toBeUndefined();
    expect(labelRefusal("🛒".repeat(40), "app")).toBeUndefined();
  });

  it("refuses blank and longer labels, naming the field", () => {
    expect(labelRefusal("   ", "app")).toBe("An app's name is 1 to 40 characters.");
    expect(labelRefusal("a".repeat(41), "environment")).toBe("An environment's name is 1 to 40 characters.");
  });
});
