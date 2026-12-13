import { format, isSameDay } from "date-fns";
import type { GitHubState, MentionData } from "@qbrix/ui/components/github";
import type { RailEntry } from "@qbrix/ui/components/time-rail";
import type { HistoryEntry, MentionEntry } from "@/lib/api/types";

const SHA_SHOWN = 7;

export function isMention(entry: HistoryEntry): entry is MentionEntry {
  return entry.type === "mention";
}

export function mentionState(mention: MentionEntry): GitHubState {
  return mention.kind === "commit" ? "commit" : (mention.state ?? "open");
}

/** what names it on GitHub: "#491" or "3f9c2e1" */
export function mentionRef(mention: MentionEntry): string {
  return mention.kind === "commit" ? (mention.sha ?? "").slice(0, SHA_SHOWN) : `#${mention.number}`;
}

/** "acme/shop#491", "acme/shop@3f9c2e1" */
export function mentionLabel(mention: MentionEntry): string {
  return mention.kind === "commit" ? `${mention.repository}@${mentionRef(mention)}` : `${mention.repository}${mentionRef(mention)}`;
}

/** who closed a pull request isn't known, so a closed one names nobody */
export function mentionVerb(mention: MentionEntry): string {
  switch (mentionState(mention)) {
    case "commit":
      return `by ${mention.author}, on the default branch`;
    case "merged":
      return `merged by ${mention.merged_by ?? mention.author}`;
    case "closed":
      return "closed, not merged";
    default:
      return `opened by ${mention.author}`;
  }
}

/** under a pull request that has moved on from open: who opened it, and when */
export function mentionMeta(mention: MentionEntry): string | undefined {
  const state = mentionState(mention);
  if (state !== "merged" && state !== "closed") return undefined;
  const opened = mention.opened_at ? `, ${format(Date.parse(mention.opened_at), "d MMM")}` : "";
  return `opened by ${mention.author}${opened}`;
}

export function toMentionData(mention: MentionEntry, now: number): MentionData {
  const at = Date.parse(mention.at);
  return {
    label: mentionLabel(mention),
    url: mention.url,
    state: mentionState(mention),
    verb: mentionVerb(mention),
    title: mention.title,
    meta: mentionMeta(mention),
    // the rail already says the time of one that moved today
    time: isSameDay(at, now) ? "" : format(at, "HH:mm"),
  };
}

export function toMentionRailEntry(mention: MentionEntry, cycleStart: number, now: number): RailEntry {
  const at = Date.parse(mention.at);
  return {
    key: mention.id,
    kind: "github",
    at: isSameDay(at, now) ? format(at, "HH:mm") : format(at, "d MMM"),
    state: at >= cycleStart ? "live" : "sealed",
  };
}

/** the pull request whose merge suggests launching a draft */
export function newestMergedPullRequest(mentions: MentionEntry[]): MentionEntry | undefined {
  return mentions
    .filter((mention) => mention.kind === "pull_request" && mention.state === "merged" && mention.merged_at)
    .sort((a, b) => Date.parse(b.merged_at ?? "") - Date.parse(a.merged_at ?? ""))[0];
}

/** "merged by grace, 4 Oct at 15:31" */
export function mergedLine(mention: MentionEntry, withTime = true): string {
  const at = mention.merged_at ? Date.parse(mention.merged_at) : null;
  const when = at === null ? "" : `, ${format(at, withTime ? "d MMM 'at' HH:mm" : "d MMM")}`;
  return `merged by ${mention.merged_by ?? mention.author}${when}`;
}
