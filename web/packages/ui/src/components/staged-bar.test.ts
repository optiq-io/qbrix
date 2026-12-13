import { describe, expect, it } from "vitest";
import { applyLabel } from "./staged-bar";

describe("applyLabel", () => {
  it("never counts", () => {
    expect(applyLabel(1)).toBe("Apply");
    expect(applyLabel(2)).toBe("Apply all");
    expect(applyLabel(3)).toBe("Apply all");
  });
});
