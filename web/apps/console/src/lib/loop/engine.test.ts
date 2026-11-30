import { describe, expect, it } from "vitest";
import type { Engine } from "@/lib/api/types";
import { engineChip, engineLabel, isVersionSwitch, parseSpec, resolvedVersion, versionLine } from "./engine";

const SPINOZA: Engine = {
  name: "spinoza",
  title: "Spinoza",
  default: true,
  latest: "1.3",
  versions: ["1.0", "1.1", "1.2", "1.3"],
  suits: "Most loops",
  learns_from: "Outcomes",
  needs: "Nothing",
  needs_context: false,
};

describe("parseSpec", () => {
  it("reads the three forms the API accepts", () => {
    expect(parseSpec("spinoza")).toEqual({ name: "spinoza", major: null, minor: null });
    expect(parseSpec("spinoza:1")).toEqual({ name: "spinoza", major: 1, minor: null });
    expect(parseSpec("spinoza:1.3")).toEqual({ name: "spinoza", major: 1, minor: 3 });
  });
});

describe("engineLabel", () => {
  it("names the engine with the version that runs", () => {
    expect(engineLabel("spinoza:1", "1.3")).toBe("Spinoza 1.3");
    expect(engineLabel("buridan")).toBe("Buridan");
  });
});

describe("versionLine", () => {
  it("reads following a major and staying on a minor", () => {
    expect(versionLine("spinoza:1", "1.3")).toBe("follows 1.x");
    expect(versionLine("spinoza:1.3", "1.3")).toBe("stays on 1.3");
    expect(versionLine("spinoza", "1.3")).toBe("follows 1.x");
  });
});

describe("isVersionSwitch", () => {
  const cycle = { engine: "spinoza:1", engine_version: "1.3" };

  it("is staying on the minor the cycle runs, or following its major", () => {
    expect(isVersionSwitch(cycle, "spinoza:1.3")).toBe(true);
    expect(isVersionSwitch({ engine: "spinoza:1.3", engine_version: "1.3" }, "spinoza:1")).toBe(true);
  });

  it("isn't another minor, another major, another engine or a bare name", () => {
    expect(isVersionSwitch(cycle, "spinoza:1.2")).toBe(false);
    expect(isVersionSwitch(cycle, "spinoza:2")).toBe(false);
    expect(isVersionSwitch(cycle, "buridan:1")).toBe(false);
    expect(isVersionSwitch(cycle, "spinoza")).toBe(false);
  });
});

describe("resolvedVersion", () => {
  it("is the pinned minor, else the newest of the major, else the latest", () => {
    expect(resolvedVersion("spinoza:1.0", [SPINOZA])).toBe("1.0");
    expect(resolvedVersion("spinoza:1", [SPINOZA])).toBe("1.3");
    expect(resolvedVersion("spinoza", [SPINOZA])).toBe("1.3");
    expect(resolvedVersion("leibniz:1", [SPINOZA])).toBeUndefined();
  });
});

describe("engineChip", () => {
  it("names an engine the way a diff chip does", () => {
    expect(engineChip("buridan:1", "1.0")).toBe("buridan 1.0");
  });
});
