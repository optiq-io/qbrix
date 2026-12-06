import { describe, expect, it } from "vitest";
import type { ChangeEntry, HistoryEntry, LoopCycleDetail, MentionEntry } from "@/lib/api/types";
import {
  addressedEntry,
  choose,
  historyAddress,
  historyParams,
  historyRail,
  historySections,
  noneMatch,
  parseHistoryFilters,
  showsNotesByPeople,
} from "./history";

const NOW = new Date(2026, 9, 14, 12, 0).getTime();
const OCT = (day: number, hour = 9) => new Date(2026, 9, day, hour).toISOString();

function cycle(number: number, started: string, ended: string | null = null): LoopCycleDetail {
  return {
    id: `c${number}`,
    number,
    engine: "spinoza:1",
    engine_version: "1.3",
    metric_version: "1.0",
    context: null,
    started_at: started,
    ended_at: ended,
    options: [],
  };
}

function change(id: string, at: string, kind = "loop.rename", diff: ChangeEntry["diff"] = []): HistoryEntry {
  return { type: "change", id, at, kind, diff, pieces: [] } as unknown as HistoryEntry;
}

function mention(id: string, at: string): MentionEntry {
  return {
    type: "mention",
    id,
    kind: "pull_request",
    repository: "acme/shop",
    number: 491,
    sha: null,
    title: "Track checkout",
    author: "ada",
    state: "open",
    url: "https://github.com/acme/shop/pull/491",
    at,
    opened_at: at,
    merged_at: null,
    closed_at: null,
    merged_by: null,
  };
}

const CYCLE_1 = cycle(1, OCT(2), OCT(6));
const CYCLE_2 = cycle(2, OCT(6, 10));

describe("history filters", () => {
  it("reads show and who from the address, and ignores what it doesn't know", () => {
    expect(parseHistoryFilters(new URLSearchParams("show=notes&who=connection"))).toEqual({
      show: "notes",
      who: "connection",
    });
    expect(parseHistoryFilters(new URLSearchParams("show=everything&who=robots"))).toEqual({ show: "all", who: null });
  });

  it("never narrows GitHub entries by who", () => {
    expect(parseHistoryFilters(new URLSearchParams("show=github&who=member"))).toEqual({ show: "github", who: null });
    expect(choose({ show: "all", who: "member" }, { show: "github" })).toEqual({ show: "github", who: null });
    expect(choose({ show: "github", who: null }, { who: "connection" })).toEqual({ show: "all", who: "connection" });
    expect(choose({ show: "notes", who: null }, { who: "member" })).toEqual({ show: "notes", who: "member" });
  });

  it("writes only what narrows, and keeps the open change", () => {
    expect(historyParams({ show: "all", who: null }).toString()).toBe("");
    expect(historyParams({ show: "changes", who: "qbrix" }).toString()).toBe("show=changes&who=qbrix");
    expect(historyAddress("/next/loops/hero/history", { show: "notes", who: null }, { type: "change", id: "ch1" })).toBe(
      "/next/loops/hero/history?show=notes&change=ch1",
    );
    expect(historyAddress("/next/loops/hero/history", { show: "github", who: null }, { type: "mention", id: "m1" })).toBe(
      "/next/loops/hero/history?show=github&mention=m1",
    );
    expect(addressedEntry(new URLSearchParams("mention=m1"))).toEqual({ type: "mention", id: "m1" });
    expect(addressedEntry(new URLSearchParams("change=ch1"))).toEqual({ type: "change", id: "ch1" });
    expect(addressedEntry(new URLSearchParams(""))).toBeNull();
    expect(historyAddress("/next/loops/hero/history", { show: "all", who: null }, null)).toBe(
      "/next/loops/hero/history",
    );
  });

  it("says what found nothing", () => {
    expect(noneMatch({ show: "notes", who: null })).toBe("No notes yet.");
    expect(noneMatch({ show: "all", who: "connection" })).toBe("No changes by agents.");
    expect(noneMatch({ show: "github", who: null })).toBe("No pull requests or commits mention this loop yet.");
  });

  it("knows when a person's new note belongs on the page", () => {
    expect(showsNotesByPeople({ show: "all", who: null })).toBe(true);
    expect(showsNotesByPeople({ show: "notes", who: "member" })).toBe(true);
    expect(showsNotesByPeople({ show: "changes", who: null })).toBe(false);
    expect(showsNotesByPeople({ show: "all", who: "qbrix" })).toBe(false);
    expect(showsNotesByPeople({ show: "github", who: null })).toBe(false);
  });
});

describe("historySections", () => {
  it("puts each run of entries under its cycle, and the start under the cycle it started", () => {
    const start = change("start", OCT(6, 9), "cycle.start", [{ field: "cycle", before: "1", after: "2" }]);
    const entries = [change("note", OCT(8)), start, change("rename", OCT(4)), change("create", OCT(1), "loop.create")];

    const sections = historySections(entries, [CYCLE_2, CYCLE_1]);

    expect(sections.map((section) => [section.cycle?.number ?? null, section.entries.map((entry) => entry.id)])).toEqual([
      [2, ["note", "start"]],
      [1, ["rename"]],
      [null, ["create"]],
    ]);
  });
});

describe("historyRail", () => {
  it("draws Now, an anchor per cycle, and ink only through the running cycle", () => {
    const sections = historySections([change("note", OCT(8)), change("rename", OCT(4))], [CYCLE_2, CYCLE_1]);

    const rail = historyRail(sections, true, NOW);

    expect(rail.map((entry) => [entry.key, entry.kind, entry.state])).toEqual([
      ["now", "now", "live"],
      ["cycle-c2-0", "cycle", "live"],
      ["note", "tick", "live"],
      ["cycle-c1-1", "cycle", "sealed"],
      ["rename", "tick", "sealed"],
    ]);
  });

  it("marks a pull request as a commit node in the cycle running when it moved", () => {
    const sections = historySections([mention("pr", OCT(8)), change("rename", OCT(4))], [CYCLE_2, CYCLE_1]);

    expect(sections.map((section) => section.cycle?.number)).toEqual([2, 1]);
    expect(historyRail(sections, true, NOW).find((entry) => entry.key === "pr")).toMatchObject({
      kind: "github",
      state: "live",
      cycle: 2,
    });
  });

  it("has no Now when nothing runs", () => {
    const sections = historySections([change("create", OCT(1), "loop.create")], []);

    expect(historyRail(sections, false, NOW).map((entry) => entry.kind)).toEqual(["origin"]);
  });
});
