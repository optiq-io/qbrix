import { describe, expect, it } from "vitest";
import { countdown, inviteUntil, roleLine, withArticle } from "./copy";

describe("countdown", () => {
  it("reads minutes and padded seconds", () => {
    expect(countdown(42)).toBe("0:42");
    expect(countdown(60)).toBe("1:00");
    expect(countdown(65)).toBe("1:05");
  });

  it("never goes below zero and rounds a part second up", () => {
    expect(countdown(-3)).toBe("0:00");
    expect(countdown(4.2)).toBe("0:05");
  });
});

describe("roleLine", () => {
  it("has a line for every role an invite carries", () => {
    for (const role of ["admin", "member", "viewer"]) expect(roleLine(role)).toBeTruthy();
  });

  it("says nothing for a role it doesn't know", () => {
    expect(roleLine("owner")).toBeUndefined();
  });
});

describe("withArticle", () => {
  it("picks a or an", () => {
    expect(withArticle("member")).toBe("a member");
    expect(withArticle("admin")).toBe("an admin");
    expect(withArticle("viewer")).toBe("a viewer");
  });
});

describe("inviteUntil", () => {
  it("reads the day and month", () => {
    const noonUtc = Date.UTC(2026, 11, 13, 12) / 1000;
    expect(inviteUntil(noonUtc)).toBe("13 December");
  });
});
