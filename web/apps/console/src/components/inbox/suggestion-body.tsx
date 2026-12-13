"use client";

import Link from "next/link";
import { format } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ArrowUpRight, CircleCheck, CircleDashed, Lightbulb, Rocket } from "lucide-react";
import { buttonClass } from "@qbrix/ui/components/button";
import { LoopRef } from "@qbrix/ui/components/entity";
import { GitHubReference } from "@qbrix/ui/components/github";
import { routes } from "@/config/routes";
import { loops } from "@/lib/api/loops";
import { queryKeys } from "@/lib/api/query-keys";
import type { LaunchRow } from "@/lib/inbox/item";
import { stepHref } from "@/lib/loop/action";
import { readiness } from "@/lib/loop/fact";
import { mentionLabel, mergedLine } from "@/lib/loop/mention";

const WHY =
  "A pull request that mentions this draft merged. qbrix doesn't launch on a merge: launching is yours, and this stays here until the draft launches or is deleted.";

const AGENTS =
  "Launch opens the draft's launch confirmation. Your agents see this merge too, in loop_get; one that launches it asks you first when its level for launches is Asks first.";

/** "Launch it?" opened beside the list: the merge, the draft as it stands, and the way to its launch confirmation */
export function SuggestionBody({ row, canEdit }: { row: LaunchRow; canEdit: boolean }) {
  const { mention, loopKey } = row;
  const loop = useQuery({ queryKey: queryKeys.loops.detail(loopKey), queryFn: () => loops.get(loopKey) });
  const results = useQuery({
    queryKey: queryKeys.loops.results(loopKey, "cycle"),
    queryFn: () => loops.results(loopKey, "cycle"),
  });
  const checks = loop.data ? readiness(loop.data, results.data).checks.filter((check) => !check.optional) : [];
  const draft = loop.data?.state === "draft";
  const at = Date.parse(mention.merged_at ?? mention.at);

  return (
    <article className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <p className="n-label flex items-center gap-1.5 font-normal text-n-text-3">
          <Lightbulb size={12} aria-hidden />
          Suggestion · from GitHub, {format(at, "d MMM 'at' HH:mm")}
        </p>
        <p className="text-[19px] leading-[26px] text-n-text-2">
          {row.pieces.map((piece, index) =>
            piece.kind === "loop" ? (
              <LoopRef key={index} name={piece.name ?? row.loop} href={routes.loop(loopKey)} />
            ) : (
              <span key={index}>{piece.text}</span>
            ),
          )}
        </p>
        <p className="n-body leading-[1.5] text-n-text-2">{WHY}</p>
      </div>

      <section className="flex items-start gap-3 rounded-n-panel border border-n-line p-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="n-meta flex flex-wrap items-center gap-1.5 text-n-text-2">
            <GitHubReference label={mentionLabel(mention)} url={mention.url} state="merged" />
            {mergedLine(mention)}
          </p>
          <p className="n-body leading-[1.45] text-n-text-1">“{mention.title}”</p>
        </div>
        <a
          href={mention.url}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${mentionLabel(mention)} on GitHub`}
          className="rounded-n-control p-1 text-n-text-3 hover:text-n-text-1 focus-visible:outline-2 focus-visible:outline-n-ink"
        >
          <ArrowUpRight size={14} />
        </a>
      </section>

      {checks.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="n-label font-normal text-n-text-3">The draft, as it stands</h3>
          <ul className="flex flex-col gap-2">
            {checks.map((check) => {
              const Icon = check.done ? CircleCheck : CircleDashed;
              return (
                <li key={check.label} className="n-meta flex items-center gap-2">
                  <Icon size={14} className={check.done ? "shrink-0 text-n-ok-fg" : "shrink-0 text-n-text-3"} />
                  <span className="w-[150px] shrink-0 font-medium text-n-text-1">{check.label}</span>
                  <span className="min-w-0 text-n-text-2">{check.detail}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {canEdit && draft && (
          <Link href={stepHref(loopKey, "launch")} className={buttonClass("primary", "md")}>
            <Rocket size={13} />
            Launch…
          </Link>
        )}
        <Link href={routes.loop(loopKey)} className={buttonClass("secondary", "md")}>
          Open the draft
          <ArrowRight size={12} />
        </Link>
      </div>
      <p className="n-meta leading-[1.5] text-n-text-3">{AGENTS}</p>
    </article>
  );
}
