import { describe, expect, it } from "vitest";
import type { GitHub } from "@/lib/api/types";
import { isOutcome, mentionsLine, organisationRefusal, reach, returnNotice, setUpLine, shape } from "./fact";

const NOW = Date.parse("2026-12-06T15:00:00");

function found(overrides: Partial<GitHub>): GitHub {
  return { connected: false, repositories: [], reachable: null, ...overrides };
}

const connected = found({
  connected: true,
  owner: "acme",
  set_up_by: { id: "u1", name: "Mustafa" },
  at: "2026-10-03T09:00:00",
});

describe("shape", () => {
  it("is connected once installed", () => {
    expect(shape(connected)).toBe("connected");
  });

  it("is half installed when an admin can finish the install", () => {
    expect(shape(found({ owner: "acme", install_url: "https://github.com/apps/x/installations/new" }))).toBe(
      "half-installed",
    );
  });

  it("is not connected for a member, who gets no install link", () => {
    expect(shape(found({ owner: "acme" }))).toBe("not-connected");
  });
});

describe("reach", () => {
  it("warns before connecting when the address rules GitHub out", () => {
    const note = "GitHub can't reach localhost:8080: it is a private address.";
    expect(reach(found({ reachable: false, reach_note: note }))).toEqual({ kind: "unreachable", note });
  });

  it("says nothing before connecting when nothing rules it out", () => {
    expect(reach(found({}))).toEqual({ kind: "silent" });
  });

  it("waits for the first event once connected", () => {
    expect(reach(connected)).toEqual({ kind: "waiting" });
  });

  it("says where GitHub sends events when it isn't here, before anything else", () => {
    const note = "GitHub sends this workspace's events to old.example.com, not qbrix.example.com, where qbrix is now.";
    expect(reach({ ...connected, reachable: false, reach_note: note, sends_to: "old.example.com" })).toEqual({
      kind: "moved",
      note,
    });
  });

  it("is reached once an event arrived", () => {
    expect(reach({ ...connected, reachable: true })).toEqual({ kind: "reached" });
  });
});

describe("setUpLine", () => {
  it("names the owner, who set it up and when", () => {
    expect(setUpLine(connected, NOW)).toBe("acme's own read-only app  ·  set up by Mustafa on 3 Oct");
  });

  it("adds the year when it isn't this one", () => {
    expect(setUpLine({ ...connected, at: "2025-10-03T09:00:00" }, NOW)).toBe(
      "acme's own read-only app  ·  set up by Mustafa on 3 Oct 2025",
    );
  });
});

describe("mentionsLine", () => {
  it("says when none arrived", () => {
    expect(mentionsLine({ full_name: "acme/shop", mentions: 0, last_mention: null }, NOW)).toBe("No mentions yet");
  });

  it("counts them, with the day of the last", () => {
    expect(mentionsLine({ full_name: "acme/shop", mentions: 31, last_mention: "2026-10-04T12:00:00" }, NOW)).toBe(
      "31 mentions  ·  last 4 Oct",
    );
    expect(mentionsLine({ full_name: "acme/web", mentions: 1, last_mention: "2026-10-02T12:00:00" }, NOW)).toBe(
      "1 mention  ·  last 2 Oct",
    );
  });
});

describe("returnNotice", () => {
  const names = { owner: "acme-io", workspace: "acme" };

  it("reads each way back from GitHub", () => {
    expect(returnNotice("installed", names).tone).toBe("ok");
    expect(returnNotice("requested", names)).toEqual({
      tone: "new",
      title: "An owner of acme-io has to approve the app on GitHub.",
      body: "This page shows it connected once they do. Nothing else is needed here.",
    });
    expect(returnNotice("state", names).tone).toBe("part");
    expect(returnNotice("already_connected", names).title).toBe("GitHub is already connected for acme.");
    expect(returnNotice("unavailable", names).tone).toBe("no");
  });

  it("knows only the outcomes the API sends", () => {
    expect(isOutcome("installed")).toBe(true);
    expect(isOutcome("whatever")).toBe(false);
    expect(isOutcome(null)).toBe(false);
  });
});

describe("organisationRefusal", () => {
  it("accepts empty and GitHub's names", () => {
    expect(organisationRefusal("")).toBeUndefined();
    expect(organisationRefusal(" acme-io ")).toBeUndefined();
  });

  it("refuses what GitHub would", () => {
    expect(organisationRefusal("-acme")).toBeDefined();
    expect(organisationRefusal("acme/web")).toBeDefined();
    expect(organisationRefusal("a".repeat(40))).toBeDefined();
  });
});
