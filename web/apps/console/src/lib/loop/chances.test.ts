import { describe, expect, it } from "vitest";
import type { SetChances } from "@/lib/api/types";
import { chancesStretch, runningChances } from "./chances";

const NOW = new Date(2026, 9, 14, 12, 0).getTime();
const STARTED = new Date(2026, 9, 10, 12, 0).toISOString();

function cycle(chances: Partial<SetChances>) {
  return {
    started_at: STARTED,
    controls: {
      chances: {
        options: { control: 70, urgency: 30 },
        split: "70/30",
        days: null,
        until: null,
        decisions: null,
        ended_at: null,
        ended_by: null,
        ...chances,
      },
    },
  };
}

describe("runningChances", () => {
  it("says the split and when it ends", () => {
    const until = new Date(2026, 9, 20, 9, 30).toISOString();
    expect(runningChances(cycle({ days: 10, until }), NOW)).toBe("set chances 70/30 until 20 Oct 09:30");
    expect(runningChances(cycle({ decisions: 5000 }), NOW)).toBe("set chances 70/30 for 5,000 decisions");
  });

  it("is silent once they ended, their time passed, or none were set", () => {
    const passed = new Date(2026, 9, 12).toISOString();
    expect(runningChances(cycle({ until: passed }), NOW)).toBeUndefined();
    expect(runningChances(cycle({ decisions: 5, ended_at: passed, ended_by: "decisions" }), NOW)).toBeUndefined();
    expect(runningChances({ controls: null }, NOW)).toBeUndefined();
  });
});

describe("chancesStretch", () => {
  it("runs from the cycle's start to where they ended, or to now", () => {
    const ended = new Date(2026, 9, 12).toISOString();
    expect(chancesStretch(cycle({ decisions: 5, ended_at: ended }), NOW)?.to).toBe(Date.parse(ended));
    expect(chancesStretch(cycle({ decisions: 5 }), NOW)).toEqual({
      from: Date.parse(STARTED),
      to: NOW,
      label: "set chances 70/30",
    });
  });
});
