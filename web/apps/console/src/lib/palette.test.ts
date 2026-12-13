import { describe, expect, it } from "vitest";
import { matchRank, metricFacts, scopeFromPath, search } from "./palette";

describe("scopeFromPath", () => {
  it("finds the loop on its page and on each tab", () => {
    expect(scopeFromPath("/loops/checkout-headline")).toEqual({ key: "checkout-headline", tab: "overview" });
    expect(scopeFromPath("/loops/checkout-headline/cycles")).toEqual({ key: "checkout-headline", tab: "cycles" });
  });

  it("has no loop anywhere else", () => {
    expect(scopeFromPath("/")).toBeNull();
    expect(scopeFromPath("/loops/new")).toBeNull();
    expect(scopeFromPath("/metrics/search_clicked")).toBeNull();
    expect(scopeFromPath("/loops/checkout/somewhere")).toBeNull();
  });
});

describe("search", () => {
  const loops = [
    { name: "Seasonal banner", key: "banner" },
    { name: "Checkout headline", key: "checkout" },
    { name: "Search ranking", key: "search-ranking" },
  ];
  const byNameOrKey = (loop: { name: string; key: string }) => [loop.name, loop.key];

  it("finds by name or key, ignoring case, those starting with the query first", () => {
    expect(search(loops, "sea", byNameOrKey).map((loop) => loop.key)).toEqual(["banner", "search-ranking"]);
    expect(search(loops, "CHECK", byNameOrKey).map((loop) => loop.key)).toEqual(["checkout"]);
    expect(search(loops, "ranking", byNameOrKey).map((loop) => loop.key)).toEqual(["search-ranking"]);
  });

  it("keeps everything for an empty query, and nothing that doesn't match", () => {
    expect(search(loops, "  ", byNameOrKey)).toHaveLength(3);
    expect(search(loops, "zzz", byNameOrKey)).toEqual([]);
  });

  it("ranks a field that starts with the query over one that contains it", () => {
    expect(matchRank("head", "Checkout headline", "head")).toBe(2);
    expect(matchRank("head", "Checkout headline")).toBe(1);
    expect(matchRank("head", "Pricing")).toBe(0);
  });
});

describe("metricFacts", () => {
  it("names the type, the window and how many loops use it", () => {
    const loop = { id: "l", key: "k", name: "N" } as never;
    expect(metricFacts({ type: "conversion", window_seconds: 3600, loops: [loop] })).toBe("Conversion · 1 hour · 1 loop");
    expect(metricFacts({ type: "value", window_seconds: 7 * 86400, loops: [] })).toBe("Value · 7 days · 0 loops");
  });
});
