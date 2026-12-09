import { format, isSameYear } from "date-fns";
import type { Invite, User } from "@/lib/api/types";

export type Role = User["role"];

export const ROLES: { value: Role; label: string; hint: string }[] = [
  { value: "admin", label: "Admin", hint: "Everything a member does, and manages members, keys, alerts and GitHub." },
  { value: "member", label: "Member", hint: "Changes loops and metrics." },
  { value: "viewer", label: "Viewer", hint: "Reads everything, changes nothing." },
];

export function roleLabel(role: string): string {
  return ROLES.find((one) => one.value === role)?.label ?? role;
}

export type RosterEntry = { kind: "person"; user: User } | { kind: "invite"; invite: Invite; ended: boolean };

export type MemberFilter = "everyone" | Role | "deactivated" | "invited";

const byName = (user: User) => (user.name || user.email).toLocaleLowerCase();

export function roster(users: User[], invites: Invite[], now: number): RosterEntry[] {
  const waiting = invites
    .filter((invite) => invite.status === "pending")
    .sort((a, b) => a.expires_at - b.expires_at)
    .map((invite): RosterEntry => ({ kind: "invite", invite, ended: invite.expires_at * 1000 <= now }));
  const people = [...users]
    .sort((a, b) => byName(a).localeCompare(byName(b)))
    .map((user): RosterEntry => ({ kind: "person", user }));
  return [...waiting, ...people];
}

export function matches(entry: RosterEntry, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  const fields = entry.kind === "invite" ? [entry.invite.email] : [entry.user.name ?? "", entry.user.email];
  return fields.some((field) => field.toLocaleLowerCase().includes(needle));
}

export function inFilter(entry: RosterEntry, filter: MemberFilter): boolean {
  if (filter === "everyone") return true;
  if (filter === "invited") return entry.kind === "invite";
  if (entry.kind === "invite") return false;
  if (filter === "deactivated") return !entry.user.is_active;
  return entry.user.is_active && entry.user.role === filter;
}

export const FILTERS: MemberFilter[] = ["everyone", "admin", "member", "viewer", "deactivated", "invited"];

export function counts(entries: RosterEntry[], query: string): Record<MemberFilter, number> {
  const found = entries.filter((entry) => matches(entry, query));
  return Object.fromEntries(
    FILTERS.map((filter) => [filter, found.filter((entry) => inFilter(entry, filter)).length]),
  ) as Record<MemberFilter, number>;
}

export function activeAdmins(users: User[]): number {
  return users.filter((user) => user.is_active && user.role === "admin").length;
}

export function day(seconds: number, now: number): string {
  const when = seconds * 1000;
  return format(when, isSameYear(when, now) ? "d MMM" : "d MMM yyyy");
}

export function joined(user: User, now: number): string {
  return `Joined ${day(user.created_at, now)}`;
}

export function ends(entry: { invite: Invite; ended: boolean }, now: number): string {
  return `${entry.ended ? "Ended" : "Ends"} ${day(entry.invite.expires_at, now)}`;
}

export function worksUntil(invite: Invite): string {
  return format(invite.expires_at * 1000, "d MMM, HH:mm");
}

/** an invite the server refused, said under the fields; undefined for anything to toast */
export function inviteRefusal(code: string | undefined, email: string, detail: string): string | undefined {
  switch (code) {
    case "ALREADY_MEMBER":
      return `${email} is already a member.`;
    case "INVITE_PENDING":
      return `${email} already has an invite waiting. Resend it from its row, or revoke it first.`;
    case "SEAT_LIMIT_REACHED":
      return "Every seat on the plan is taken: everyone here, deactivated people included, and each waiting invite holds one. Revoke an invite to free one.";
    case "INVITE_LIMIT_EXCEEDED":
      return `${sentence(detail)} Pending and revoked invites count toward the limit. It resets at midnight UTC.`;
    default:
      return undefined;
  }
}

/** the server's lowercase "this workspace has sent … - try again tomorrow" as sentences */
function sentence(text: string): string {
  return text
    .split(/\s+-\s+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const capital = part.charAt(0).toUpperCase() + part.slice(1);
      return /[.!?]$/.test(capital) ? capital : `${capital}.`;
    })
    .join(" ");
}

export function initial(user: User): string {
  return (user.name || user.email).trim().charAt(0).toUpperCase();
}
