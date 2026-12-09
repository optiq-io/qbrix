import { describe, expect, it } from "vitest";
import type { Invite, User } from "@/lib/api/types";
import { activeAdmins, counts, ends, inFilter, inviteRefusal, joined, matches, roster } from "./member";

const NOW = Date.parse("2026-12-08T15:00:00Z");
const at = (iso: string) => Date.parse(iso) / 1000;

function user(overrides: Partial<User>): User {
  return {
    id: "u1",
    email: "ada@acme.co",
    name: "Ada",
    plan_tier: null,
    role: "member",
    created_at: at("2026-10-09T09:00:00Z"),
    is_active: true,
    email_verified: true,
    edition: "oss",
    ...overrides,
  } as User;
}

function invite(overrides: Partial<Invite>): Invite {
  return {
    id: "i1",
    email: "sam@acme.co",
    role: "member",
    status: "pending",
    invited_by: "u1",
    expires_at: at("2026-12-10T12:00:00Z"),
    created_at: at("2026-12-07T12:00:00Z"),
    ...overrides,
  };
}

const people = [
  user({ id: "u1", name: "Mustafa", email: "mustafa@acme.co", role: "admin" }),
  user({ id: "u2", name: "ada", email: "ada@acme.co", role: "admin" }),
  user({ id: "u3", name: "Jonas", email: "jonas@acme.co" }),
  user({ id: "u4", name: "Ravi", email: "ravi@acme.co", is_active: false }),
  user({ id: "u5", name: "Lea", email: "lea@acme.co", role: "viewer" }),
];

describe("roster", () => {
  it("puts waiting invites first, soonest to end first, then people by name", () => {
    const list = roster(
      people,
      [
        invite({ id: "late", expires_at: at("2026-12-11T12:00:00Z") }),
        invite({ id: "soon" }),
        invite({ id: "used", status: "accepted" }),
      ],
      NOW,
    );
    expect(list.map((entry) => (entry.kind === "invite" ? entry.invite.id : entry.user.name))).toEqual([
      "soon",
      "late",
      "ada",
      "Jonas",
      "Lea",
      "Mustafa",
      "Ravi",
    ]);
  });

  it("marks an invite whose link has passed its end", () => {
    const [entry] = roster([], [invite({ expires_at: at("2026-12-01T09:00:00Z") })], NOW);
    expect(entry).toMatchObject({ kind: "invite", ended: true });
    expect(entry.kind === "invite" && ends(entry, NOW)).toBe("Ended 1 Dec");
  });
});

describe("filters and search", () => {
  const list = roster(people, [invite({ email: "joana@acme.co" })], NOW);

  it("counts active people by role, deactivated apart, and everyone together", () => {
    expect(counts(list, "")).toEqual({
      everyone: 6,
      admin: 2,
      member: 1,
      viewer: 1,
      deactivated: 1,
      invited: 1,
    });
  });

  it("keeps a deactivated person out of their role's filter", () => {
    const ravi = list.find((entry) => entry.kind === "person" && entry.user.id === "u4")!;
    expect(inFilter(ravi, "member")).toBe(false);
    expect(inFilter(ravi, "deactivated")).toBe(true);
    expect(inFilter(ravi, "everyone")).toBe(true);
  });

  it("matches name or email, ignoring case, and the counts follow", () => {
    expect(list.filter((entry) => matches(entry, " JO ")).length).toBe(2);
    expect(counts(list, "jo")).toMatchObject({ everyone: 2, member: 1, invited: 1, admin: 0 });
  });
});

describe("activeAdmins", () => {
  it("counts only admins who can still sign in", () => {
    expect(activeAdmins([...people, user({ id: "u6", role: "admin", is_active: false })])).toBe(2);
  });
});

describe("joined", () => {
  it("names the day, with the year only when it isn't this one", () => {
    expect(joined(user({}), NOW)).toBe("Joined 9 Oct");
    expect(joined(user({ created_at: at("2025-10-09T09:00:00Z") }), NOW)).toBe("Joined 9 Oct 2025");
  });
});

describe("inviteRefusal", () => {
  it("says each refusal under the fields", () => {
    expect(inviteRefusal("ALREADY_MEMBER", "jonas@acme.co", "")).toBe("jonas@acme.co is already a member.");
    expect(inviteRefusal("INVITE_PENDING", "sam@acme.co", "")).toBe(
      "sam@acme.co already has an invite waiting. Resend it from its row, or revoke it first.",
    );
    expect(
      inviteRefusal(
        "INVITE_LIMIT_EXCEEDED",
        "sam@acme.co",
        "this workspace has sent its 25 invites for today - try again tomorrow",
      ),
    ).toBe(
      "This workspace has sent its 25 invites for today. Try again tomorrow. Pending and revoked invites count toward the limit. It resets at midnight UTC.",
    );
  });

  it("leaves anything else to the toast", () => {
    expect(inviteRefusal("BAD_REQUEST", "sam@acme.co", "nope")).toBeUndefined();
    expect(inviteRefusal(undefined, "sam@acme.co", "nope")).toBeUndefined();
  });
});
