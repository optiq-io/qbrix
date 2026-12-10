import { describe, expect, it } from "vitest";
import { setUp, type SetUpReads } from "./set-up";

const NONE: SetUpReads = { connected: false, webhook: false, github: false, loops: false, admin: true };

describe("setUp", () => {
  it("starts with your connection", () => {
    const card = setUp(NONE);
    expect(card?.done).toBe(0);
    expect(card?.next).toMatchObject({ key: "connection", href: "/settings/you/connections/connect" });
  });

  it("moves to the webhook, then the first loop, in order", () => {
    expect(setUp({ ...NONE, connected: true })?.next).toMatchObject({ key: "webhook", href: "/settings/workspace/alerts" });
    expect(setUp({ ...NONE, connected: true, webhook: true })?.next).toMatchObject({ key: "loop", href: "/loops/new" });
  });

  it("tells a member to ask an admin for the webhook", () => {
    const card = setUp({ ...NONE, connected: true, admin: false });
    expect(card?.next.line).toBe("Next, ask an admin to add the alerts webhook, so qbrix can reach you when something's off.");
  });

  it("counts GitHub only once it is connected, and never waits for it", () => {
    const reads = { ...NONE, connected: true, webhook: true };
    expect(setUp(reads)?.done).toBe(2);
    expect(setUp({ ...reads, github: true })?.done).toBe(3);
    expect(setUp({ ...reads, loops: true })).toBeNull();
    expect(setUp({ ...reads, loops: true, github: true })).toBeNull();
  });

  it("marks only GitHub optional", () => {
    expect(setUp(NONE)?.steps.filter((step) => step.optional).map((step) => step.key)).toEqual(["github"]);
  });
});
