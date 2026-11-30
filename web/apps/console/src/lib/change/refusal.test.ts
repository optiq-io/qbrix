import { describe, expect, it } from "vitest";
import { ApiError } from "../api/types";
import { answerRefusalOf, asSentence, refusalOf } from "./refusal";

describe("refusalOf", () => {
  it("names the later change when something moved it", () => {
    const error = new ApiError(409, "a later change exists", "CHANGE_NOT_UNDOABLE", { later_change_id: "later" });
    expect(refusalOf(error)).toEqual({ kind: "moved", laterId: "later" });
  });

  it("carries the reason for any other refusal", () => {
    const error = new ApiError(409, "already undone", "CHANGE_NOT_UNDOABLE");
    expect(refusalOf(error)).toEqual({ kind: "refused", detail: "already undone" });
  });

  it("leaves every other failure to the toast", () => {
    expect(refusalOf(new ApiError(403, "no", "INSUFFICIENT_SCOPES"))).toBeNull();
    expect(refusalOf(new Error("network"))).toBeNull();
  });
});

describe("asSentence", () => {
  it("capitalises and closes the proxy's reason", () => {
    expect(asSentence("deleting a loop cannot be undone")).toBe("Deleting a loop cannot be undone.");
    expect(asSentence("Already a sentence.")).toBe("Already a sentence.");
  });

  it("starts every sentence with a capital", () => {
    expect(asSentence("loop is committed. nothing was applied; the change still waits")).toBe(
      "Loop is committed. Nothing was applied; the change still waits.",
    );
  });
});

describe("answerRefusalOf", () => {
  it("names the change that moved the loop, when one did", () => {
    const error = new ApiError(409, "moved", "CHANGE_NO_LONGER_APPLIES", { later_change_id: "later" });
    expect(answerRefusalOf(error)).toEqual({ laterId: "later", detail: "moved" });
  });

  it("still refuses when nothing later moved it", () => {
    const error = new ApiError(409, "loop is committed", "CHANGE_NO_LONGER_APPLIES");
    expect(answerRefusalOf(error)).toEqual({ laterId: null, detail: "loop is committed" });
  });

  it("leaves every other failure to the toast", () => {
    expect(answerRefusalOf(new ApiError(409, "answered", "CHANGE_ANSWERED"))).toBeNull();
  });
});
