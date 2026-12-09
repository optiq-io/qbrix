import { describe, expect, it } from "vitest";
import { isChangeLink } from "./redirect";

describe("isChangeLink", () => {
  it("names a link to one change", () => {
    expect(isChangeLink("/changes/c1")).toBe(true);
  });

  it("leaves the changes list, other pages and home alone", () => {
    expect(isChangeLink("/changes")).toBe(false);
    expect(isChangeLink("/changes?change=c1")).toBe(false);
    expect(isChangeLink("/inbox")).toBe(false);
    expect(isChangeLink("/")).toBe(false);
  });
});
