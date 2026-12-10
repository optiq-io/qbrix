import { describe, expect, it } from "vitest";
import { connectClientHref, findSection, settingsHref, visibleSections } from "./section";

describe("the workspace's Connections", () => {
  it("sits between Members and Keys for an admin", () => {
    expect(visibleSections("workspace", "admin").map((section) => section.slug)).toEqual([
      "general",
      "members",
      "connections",
      "keys",
      "alerts",
      "github",
    ]);
  });

  it("is absent for members and viewers, and not found at its address", () => {
    for (const role of ["member", "viewer"] as const) {
      expect(visibleSections("workspace", role).some((section) => section.slug === "connections")).toBe(false);
      expect(findSection("workspace", "connections", role)).toBeUndefined();
    }
    expect(findSection("you", "connections", "viewer")?.label).toBe("Your connections");
  });
});

describe("settingsHref", () => {
  it("addresses one connection under its section", () => {
    expect(settingsHref("you", "connections", "c 1")).toBe("/settings/you/connections/c%201");
  });
});

describe("Connect your client", () => {
  it("is a page under Your connections, so Your connections stays the current section", () => {
    expect(connectClientHref).toBe("/settings/you/connections/connect");
  });
});
