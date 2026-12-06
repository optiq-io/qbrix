import { describe, expect, it } from "vitest";
import type { MentionEntry } from "@/lib/api/types";
import {
  mentionLabel,
  mentionMeta,
  mentionState,
  mentionVerb,
  mergedLine,
  newestMergedPullRequest,
  toMentionData,
} from "./mention";

const NOW = new Date(2026, 9, 14, 12, 0).getTime();
const OCT = (day: number, hour = 9, minute = 0) => new Date(2026, 9, day, hour, minute).toISOString();

function pullRequest(overrides: Partial<MentionEntry> = {}): MentionEntry {
  return {
    type: "mention",
    id: "m1",
    kind: "pull_request",
    repository: "acme/shop",
    number: 491,
    sha: null,
    title: "Track checkout on the new payment sheet",
    author: "ada",
    state: "open",
    url: "https://github.com/acme/shop/pull/491",
    at: OCT(2, 10, 14),
    opened_at: OCT(2, 10, 14),
    merged_at: null,
    closed_at: null,
    merged_by: null,
    ...overrides,
  };
}

const MERGED = pullRequest({ state: "merged", at: OCT(4, 15, 31), merged_at: OCT(4, 15, 31), merged_by: "grace" });
const COMMIT = pullRequest({
  id: "c1",
  kind: "commit",
  number: null,
  sha: "3f9c2e1a7b",
  state: null,
  title: "Send checkout outcomes from the order code",
  url: "https://github.com/acme/shop/commit/3f9c2e1a7b",
  opened_at: null,
});

describe("a mention's words", () => {
  it("names a pull request by number and a commit by its short sha", () => {
    expect(mentionLabel(MERGED)).toBe("acme/shop#491");
    expect(mentionLabel(COMMIT)).toBe("acme/shop@3f9c2e1");
    expect(mentionState(COMMIT)).toBe("commit");
  });

  it("says what happened, and names nobody for a close it can't attribute", () => {
    expect(mentionVerb(pullRequest())).toBe("opened by ada");
    expect(mentionVerb(MERGED)).toBe("merged by grace");
    expect(mentionVerb(pullRequest({ state: "closed", closed_at: OCT(3) }))).toBe("closed, not merged");
    expect(mentionVerb(COMMIT)).toBe("by ada, on the default branch");
  });

  it("says who opened a pull request only once it has moved on", () => {
    expect(mentionMeta(pullRequest())).toBeUndefined();
    expect(mentionMeta(MERGED)).toBe("opened by ada, 2 Oct");
    expect(mentionMeta(COMMIT)).toBeUndefined();
    expect(mergedLine(MERGED)).toBe("merged by grace, 4 Oct at 15:31");
    expect(mergedLine(MERGED, false)).toBe("merged by grace, 4 Oct");
  });

  it("leaves today's time to the rail", () => {
    expect(toMentionData(pullRequest({ at: OCT(14, 9, 40) }), NOW).time).toBe("");
    expect(toMentionData(MERGED, NOW).time).toBe("15:31");
  });
});

describe("newestMergedPullRequest", () => {
  it("picks the pull request that merged last, never a commit or an open one", () => {
    const later = pullRequest({ id: "m2", number: 493, state: "merged", merged_at: OCT(6), merged_by: "ada" });
    expect(newestMergedPullRequest([pullRequest(), COMMIT, MERGED, later])?.id).toBe("m2");
    expect(newestMergedPullRequest([pullRequest(), COMMIT])).toBeUndefined();
  });
});
