import { format, isSameYear } from "date-fns";
import type { GitHub, GitHubRepository } from "@/lib/api/types";

export type Tone = "ok" | "new" | "part" | "no";
export type Notice = { tone: Tone; title: string; body?: string };

/** where GitHub sends the admin back to: `?github=<outcome>` */
export type Outcome = "installed" | "requested" | "state" | "already_connected" | "unavailable";

const OUTCOMES: readonly string[] = ["installed", "requested", "state", "already_connected", "unavailable"];

const ORGANISATION = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;

function day(at: string, now: number): string {
  const when = Date.parse(at);
  return format(when, isSameYear(when, now) ? "d MMM" : "d MMM yyyy");
}

export function isOutcome(value: string | null): value is Outcome {
  return value !== null && OUTCOMES.includes(value);
}

/** the notice a return from GitHub shows above the page. `owner` is the account the app was made on */
export function returnNotice(outcome: Outcome, names: { owner: string; workspace: string }): Notice {
  switch (outcome) {
    case "installed":
      return { tone: "ok", title: "Connected. GitHub will tell qbrix when a pull request mentions a loop." };
    case "requested":
      return {
        tone: "new",
        title: `An owner of ${names.owner} has to approve the app on GitHub.`,
        body: "This page shows it connected once they do. Nothing else is needed here.",
      };
    case "state":
      return { tone: "part", title: "That link to GitHub expired before it came back. Connect again." };
    case "already_connected":
      return { tone: "new", title: `GitHub is already connected for ${names.workspace}.` };
    case "unavailable":
      return { tone: "no", title: "GitHub didn't answer, so nothing was set up. Try again in a minute." };
  }
}

export type Shape = "connected" | "half-installed" | "not-connected";

/** an app created but never installed is half installed only for an admin, who can finish it */
export function shape(found: GitHub): Shape {
  if (found.connected) return "connected";
  return found.install_url ? "half-installed" : "not-connected";
}

export type Reach =
  | { kind: "reached" }
  | { kind: "waiting" }
  | { kind: "moved"; note: string }
  | { kind: "unreachable"; note: string }
  | { kind: "silent" };

/** what the page says about GitHub reaching the install. before connecting, only a warning is worth a line */
export function reach(found: GitHub): Reach {
  if (found.sends_to) return { kind: "moved", note: found.reach_note ?? `GitHub sends events to ${found.sends_to}.` };
  if (found.reachable === false) return { kind: "unreachable", note: found.reach_note ?? "GitHub can't reach this install." };
  if (!found.connected) return { kind: "silent" };
  return found.reachable ? { kind: "reached" } : { kind: "waiting" };
}

export function setUpLine(found: GitHub, now: number): string {
  const parts = [`${found.owner}'s own read-only app`];
  if (found.set_up_by) parts.push(`set up by ${found.set_up_by.name}${found.at ? ` on ${day(found.at, now)}` : ""}`);
  return parts.join("  ·  ");
}

export function mentionsLine(repository: GitHubRepository, now: number): string {
  if (repository.mentions === 0) return "No mentions yet";
  const count = `${repository.mentions} ${repository.mentions === 1 ? "mention" : "mentions"}`;
  return repository.last_mention ? `${count}  ·  last ${day(repository.last_mention, now)}` : count;
}

/** the server's rule, said under the field before it is sent */
export function organisationRefusal(value: string): string | undefined {
  const name = value.trim();
  if (name === "" || ORGANISATION.test(name)) return undefined;
  return "An organisation's name is letters, digits and single hyphens, up to 39 characters.";
}
