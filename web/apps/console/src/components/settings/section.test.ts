import { describe, expect, it } from "vitest";
import { connectClientHref, findSection, settingsAt, settingsHref, visibleSections } from "./section";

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

describe("settingsAt", () => {
  it("reads the scope, section and id from a settings path", () => {
    expect(settingsAt("/settings/workspace/members")).toEqual({ scope: "workspace", slug: "members", id: undefined });
    expect(settingsAt("/settings/you/connections/c%201")).toEqual({ scope: "you", slug: "connections", id: "c%201" });
  });

  it("finds no scope outside settings or in an unknown one", () => {
    expect(settingsAt("/loops/checkout")).toEqual({});
    expect(settingsAt("/settings/members")).toEqual({});
    expect(settingsAt("/settings")).toEqual({});
  });

  it("round-trips every section's address", () => {
    for (const scope of ["you", "workspace"] as const) {
      for (const { slug } of visibleSections(scope, "admin")) {
        expect(settingsAt(settingsHref(scope, slug))).toEqual({ scope, slug, id: undefined });
      }
    }
  });
});
