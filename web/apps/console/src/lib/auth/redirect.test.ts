import { describe, expect, it } from "vitest";
import { isAuthorizeLink, isChangeLink, safeRedirect, withRedirect } from "./redirect";

describe("safeRedirect", () => {
  it("keeps a path on this origin with its search and hash", () => {
    expect(safeRedirect("/loops/checkout?tab=brief#cycles")).toBe("/loops/checkout?tab=brief#cycles");
    expect(safeRedirect("/authorize?request=r1")).toBe("/authorize?request=r1");
  });

  it("goes home without a value", () => {
    expect(safeRedirect(null)).toBe("/");
    expect(safeRedirect("")).toBe("/");
  });

  it("never follows anything that leaves the origin", () => {
    expect(safeRedirect("https://evil.example/")).toBe("/");
    expect(safeRedirect("//evil.example/")).toBe("/");
    expect(safeRedirect("/\\evil.example/")).toBe("/");
    expect(safeRedirect("loops")).toBe("/");
  });

  it("refuses control characters a browser would strip into another host", () => {
    expect(safeRedirect("/\t/evil.example/")).toBe("/");
    expect(safeRedirect("/loops\u0000")).toBe("/");
  });
});

describe("withRedirect", () => {
  it("leaves the path alone when the redirect is home", () => {
    expect(withRedirect("/login", "/")).toBe("/login");
  });

  it("adds the redirect, encoded", () => {
    expect(withRedirect("/login", "/authorize?request=r1")).toBe("/login?redirect=%2Fauthorize%3Frequest%3Dr1");
  });

  it("keeps the path's own params", () => {
    expect(withRedirect("/login?registered=true", "/inbox")).toBe("/login?registered=true&redirect=%2Finbox");
  });
});

describe("isAuthorizeLink", () => {
  it("names the way to approving a connection", () => {
    expect(isAuthorizeLink("/authorize?request=r1")).toBe(true);
    expect(isAuthorizeLink("/authorize")).toBe(true);
  });

  it("leaves other pages alone", () => {
    expect(isAuthorizeLink("/authorized")).toBe(false);
    expect(isAuthorizeLink("/")).toBe(false);
  });
});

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
