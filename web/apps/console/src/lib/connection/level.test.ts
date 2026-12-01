import { describe, expect, it } from "vitest";
import type { ConnectionLevel } from "@/lib/api/types";
import {
  consentList,
  groupLevels,
  kindLabel,
  levelsSummary,
  offDefaults,
  stage,
  stageDefaults,
  stagedLine,
} from "./level";

const ROWS: ConnectionLevel[] = [
  { kind: "loop.create", level: "own", default: "own" },
  { kind: "note.add", level: "own", default: "own" },
  { kind: "loop.launch", level: "ask", default: "ask" },
  { kind: "cycle.start", level: "ask", default: "ask" },
  { kind: "brief.update", level: "ask", default: "notify" },
  { kind: "metric.delete", level: "notify", default: "notify" },
];

describe("groupLevels", () => {
  it("orders the api's rows into the console's groups", () => {
    expect(groupLevels(ROWS).map((group) => [group.name, group.rows.map((row) => row.kind)])).toEqual([
      ["Loops", ["loop.create", "brief.update", "loop.launch"]],
      ["Cycles", ["cycle.start"]],
      ["Metrics", ["metric.delete"]],
      ["Notes", ["note.add"]],
    ]);
  });

  it("keeps a kind it has no label for, under Other, by its own name", () => {
    const rows = [...ROWS, { kind: "loop.split", level: "ask", default: "ask" } as ConnectionLevel];
    expect(groupLevels(rows).at(-1)).toEqual({ name: "Other", rows: [rows.at(-1)] });
    expect(kindLabel("loop.split")).toBe("loop.split");
  });
});

describe("stage", () => {
  it("stages a new level and drops the edit when it returns to the current one", () => {
    const staged = stage(ROWS, {}, "loop.launch", "notify");
    expect(staged).toEqual({ "loop.launch": "notify" });
    expect(stage(ROWS, staged, "loop.launch", "ask")).toEqual({});
  });

  it("returns every kind to its default, and knows when any differs", () => {
    expect(stageDefaults(ROWS)).toEqual({ "brief.update": "notify" });
    expect(offDefaults(ROWS, {})).toBe(true);
    expect(offDefaults(ROWS, stageDefaults(ROWS))).toBe(false);
    expect(offDefaults(ROWS.slice(0, 2), { "note.add": "ask" })).toBe(true);
  });
});

describe("stagedLine", () => {
  it("says what one edit means for the connection", () => {
    expect(stagedLine("Claude Code", ROWS, { "loop.launch": "notify" })).toBe(
      "Launch a loop: asks first → tells you. Claude Code will launch loops on its own and tell you after.",
    );
    expect(stagedLine("Cursor", ROWS, { "loop.create": "ask" })).toBe(
      "Create a draft loop: on its own → asks first. Cursor will ask you first to create loops.",
    );
  });

  it("lists several edits in the page's order", () => {
    expect(stagedLine("Claude Code", ROWS, { "cycle.start": "own", "loop.launch": "notify" })).toBe(
      "Launch a loop → tells you · Start a cycle → on its own",
    );
  });
});

describe("levelsSummary", () => {
  it("reads Defaults, or how many changed and which", () => {
    expect(levelsSummary([])).toEqual({ value: "Defaults" });
    expect(levelsSummary([ROWS[4]])).toEqual({ value: "1 changed", detail: "Edit the brief: asks first" });
  });
});

describe("consentList", () => {
  it("lists kinds in the page's order as one phrase", () => {
    expect(consentList(["loop.retire", "cycle.start", "loop.launch"])).toBe(
      "Launch a loop, retire a loop, start a cycle",
    );
  });
});
