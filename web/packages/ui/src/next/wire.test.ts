import { describe, expect, it } from "vitest";
import { wireCalls } from "./wire";

describe("wireCalls", () => {
  it("names the loop in select and the metric in track", () => {
    expect(wireCalls({ loopKey: "checkout-headline", metricName: "checkout_completed" })).toEqual({
      select: 'select("checkout-headline", ctx)',
      outcome: "outcome(request_id, 1)",
      track: 'track("checkout_completed", 1)',
    });
  });
});
