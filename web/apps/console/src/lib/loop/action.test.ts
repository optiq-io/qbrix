import { describe, expect, it } from "vitest";
import type { Loop } from "@/lib/api/types";
import { askedStep, loopActions, stepHref, stepTab } from "./action";

function loop(state: Loop["state"], paused_from: string | null = null): Pick<Loop, "state" | "paused_from"> {
  return { state, paused_from };
}

const actions = (subject: Pick<Loop, "state" | "paused_from">) => loopActions(subject).map((entry) => entry.action);

describe("loopActions", () => {
  it("offers what each state's page offers", () => {
    expect(actions(loop("draft"))).toEqual(["launch", "delete"]);
    expect(actions(loop("live"))).toEqual(["pause", "commit", "start", "reset", "retire"]);
    expect(actions(loop("committed"))).toEqual(["reopen", "pause", "retire"]);
    expect(actions(loop("retired"))).toEqual([]);
  });

  it("starts and resets a paused loop's cycle only when it was paused from live", () => {
    expect(actions(loop("paused", "live"))).toEqual(["resume", "start", "reset", "retire"]);
    expect(actions(loop("paused", "committed"))).toEqual(["resume", "retire"]);
  });

  it("labels every action as a step that opens first", () => {
    expect(loopActions(loop("live")).every((entry) => entry.label.endsWith("…"))).toBe(true);
  });
});

describe("stepTab", () => {
  it("draws retire and delete on overview only, whichever tab the menu was opened on", () => {
    expect(stepTab("retire")).toBe("overview");
    expect(stepTab("delete")).toBe("overview");
    expect(stepTab("start")).toBe("cycles");
  });
});

describe("stepHref", () => {
  it("opens each step on the tab whose button opens it", () => {
    expect(stepHref("checkout", "pause")).toBe("/loops/checkout?do=pause");
    expect(stepHref("checkout", "start")).toBe("/loops/checkout/cycles?do=start");
    expect(stepHref("checkout", "note")).toBe("/loops/checkout/history?do=note");
  });
});

describe("askedStep", () => {
  it("opens a step the loop's state allows, on its own tab", () => {
    expect(askedStep("pause", "overview", loop("live"), true)).toBe("pause");
    expect(askedStep("start", "cycles", loop("live"), true)).toBe("start");
    expect(askedStep("note", "history", loop("draft"), true)).toBe("note");
  });

  it("ignores a step on another tab, one the state no longer allows, and nonsense", () => {
    expect(askedStep("start", "overview", loop("live"), true)).toBeNull();
    expect(askedStep("resume", "overview", loop("live"), true)).toBeNull();
    expect(askedStep("start", "cycles", loop("paused", "committed"), true)).toBeNull();
    expect(askedStep("toString", "overview", loop("live"), true)).toBeNull();
    expect(askedStep(null, "overview", loop("live"), true)).toBeNull();
  });

  it("opens nothing for a viewer", () => {
    expect(askedStep("pause", "overview", loop("live"), false)).toBeNull();
    expect(askedStep("note", "history", loop("live"), false)).toBeNull();
  });
});
