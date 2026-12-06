"use client";

import { GitCommitHorizontal, GitMerge, GitPullRequest, GitPullRequestClosed, type LucideIcon } from "lucide-react";
import { cn } from "../lib/utils";
import { HoverCard } from "./hover-card";

export type GitHubState = "open" | "merged" | "closed" | "commit";

export const GITHUB_GLYPH: Record<GitHubState, LucideIcon> = {
  open: GitPullRequest,
  merged: GitMerge,
  closed: GitPullRequestClosed,
  commit: GitCommitHorizontal,
};

/** a pull request or commit by its address: `repository#number` or `repository@sha`. the glyph shows only
    where qbrix knows the state; in free text the link's title is GitHub's address */
export function GitHubReference({
  label,
  url,
  state,
  hover,
  className,
}: {
  /** "acme/shop#491", "acme/shop@3f9c2e1" */
  label: string;
  url: string;
  state?: GitHubState;
  hover?: React.ReactNode;
  className?: string;
}) {
  const Glyph = state ? GITHUB_GLYPH[state] : undefined;
  const link = (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      title={hover ? undefined : url}
      className={cn(
        "relative z-10 font-n-mono text-n-text-1 underline decoration-n-line underline-offset-2 hover:decoration-n-text-1",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-n-ink",
      )}
    >
      {label}
    </a>
  );
  return (
    <span className={cn("inline-flex items-center gap-1 align-baseline", className)}>
      {Glyph && <Glyph size={12} aria-hidden className="shrink-0 text-n-text-2" />}
      {hover ? <HoverCard trigger={link}>{hover}</HoverCard> : link}
    </span>
  );
}

export type MentionData = {
  label: string;
  url: string;
  state: GitHubState;
  /** "merged by grace", "by ada, on the default branch" */
  verb: string;
  title: string;
  /** "opened by ada, 2 Oct", under a pull request that has moved on */
  meta?: string;
  /** already formatted; empty when the rail already says it */
  time: string;
};

/** a pull request or commit in a loop's history: not a change, so no actor and no undo */
export function MentionRow({
  mention,
  selected,
  onSelect,
  className,
}: {
  mention: MentionData;
  selected?: boolean;
  onSelect?: () => void;
  className?: string;
}) {
  return (
    <article
      className={cn(
        "relative flex flex-col gap-[3px] rounded-n-control border border-transparent px-[11px] py-[9px] transition-colors",
        onSelect && !selected && "hover:bg-n-fill-1",
        selected && "border-n-line bg-n-fill-1",
        className,
      )}
    >
      {onSelect && (
        <button
          type="button"
          aria-label={`${mention.label} ${mention.verb}`}
          aria-pressed={selected}
          onClick={onSelect}
          className="absolute inset-0 rounded-n-control focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-n-ink"
        />
      )}
      <p className="n-body flex items-center gap-1.5 leading-[1.45]">
        <GitHubReference label={mention.label} url={mention.url} state={mention.state} className="n-meta" />
        <span className="min-w-0 flex-1 text-n-text-2">{mention.verb}</span>
        {mention.time && <span className="n-meta shrink-0 text-n-text-3">{mention.time}</span>}
      </p>
      <p className="n-body leading-[1.45] text-n-text-1">“{mention.title}”</p>
      {mention.meta && <p className="n-meta leading-[1.45] text-n-text-3">{mention.meta}</p>}
    </article>
  );
}
