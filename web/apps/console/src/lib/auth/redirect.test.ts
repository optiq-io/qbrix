import { describe, expect, it } from "vitest";
import { isChangeLink } from "./redirect";

describe("isChangeLink", () => {
  it("names a link to one change", () => {
    expect(isChangeLink("/next/changes/c1")).toBe(true);
  });

  it("leaves the changes list, other pages and home alone", () => {
    expect(isChangeLink("/next/changes")).toBe(false);
    expect(isChangeLink("/next/changes?change=c1")).toBe(false);
    expect(isChangeLink("/next/inbox")).toBe(false);
    expect(isChangeLink("/")).toBe(false);
  });
});
