import { format } from "date-fns";

/** a Retry-After countdown as it reads on the button: 0:42 */
export function countdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const ROLE_LINE: Record<string, string> = {
  admin: "Admins also manage members, keys, alerts and GitHub.",
  member: "Members can start and change loops. An admin can change your role.",
  viewer: "Viewers read every loop and metric. An admin can change your role.",
};

/** what the invite's role lets a person do, under the join button */
export function roleLine(role: string): string | undefined {
  return ROLE_LINE[role];
}

/** "a member", "an admin" */
export function withArticle(role: string): string {
  return /^[aeiou]/.test(role) ? `an ${role}` : `a ${role}`;
}

/** an invite's expiry, epoch seconds, as a day: 13 December */
export function inviteUntil(expiresAt: number): string {
  return format(new Date(expiresAt * 1000), "d MMMM");
}
