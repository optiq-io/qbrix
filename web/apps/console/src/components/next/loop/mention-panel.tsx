"use client";

import { format } from "date-fns";
import { ArrowUpRight } from "lucide-react";
import { buttonClass } from "@qbrix/ui/next/button";
import { GITHUB_GLYPH } from "@qbrix/ui/next/github";
import { AskAgent } from "@/components/next/change/change-panel";
import type { Loop, MentionEntry } from "@/lib/api/types";
import { mentionLabel, mentionRef, mentionState } from "@/lib/loop/mention";

const STATE_WORD = { open: "Open", merged: "Merged", closed: "Closed, not merged" } as const;

function when(at: string): string {
  return format(Date.parse(at), "d MMM 'at' HH:mm");
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="n-label leading-[14px] text-n-text-3">{title}</h3>
      <dl className="flex flex-col gap-2">{children}</dl>
    </section>
  );
}

function Row({ label, mono, children }: { label: string; mono?: boolean; children: React.ReactNode }) {
  return (
    <div className="n-meta grid grid-cols-[72px_minmax(0,1fr)] gap-3 leading-[1.45]">
      <dt className="text-n-text-3">{label}</dt>
      <dd className={mono ? "min-w-0 break-words font-n-mono text-n-text-1" : "min-w-0 break-words text-n-text-1"}>
        {children}
      </dd>
    </div>
  );
}

/** a pull request or commit opened from a loop's history: what GitHub told qbrix, a way out to GitHub, never undo */
export function MentionPanel({ mention, loop }: { mention: MentionEntry; loop: Loop }) {
  const state = mentionState(mention);
  const Glyph = GITHUB_GLYPH[state];
  const commit = state === "commit";
  const ref = mentionRef(mention);

  return (
    <>
      <div className="flex flex-col gap-2">
        <span className="n-label inline-flex items-center gap-1 self-start rounded-n-chip bg-n-fill-2 px-1.5 py-0.5 font-normal leading-[14px] text-n-text-2">
          <Glyph size={12} aria-hidden />
          {commit ? "commit" : `pull request · ${mention.state ?? "open"}`}
        </span>
        <h2 className="n-support font-medium leading-[1.45] text-n-text-1">{mention.title}</h2>
        <p className="n-meta text-n-text-3">{when(mention.at)}</p>
      </div>
      <Section title="On GitHub">
        <Row label="Repository" mono>
          {mention.repository}
        </Row>
        <Row label={commit ? "Commit" : "Number"} mono>
          {ref}
        </Row>
        {!commit && mention.state && <Row label="State">{STATE_WORD[mention.state]}</Row>}
      </Section>
      <Section title="Who and when">
        {commit ? (
          <Row label="By">
            {mention.author}, {when(mention.at)}
          </Row>
        ) : (
          <>
            <Row label="Opened">
              {mention.author}
              {mention.opened_at && `, ${when(mention.opened_at)}`}
            </Row>
            {mention.merged_at && (
              <Row label="Merged">
                {mention.merged_by ?? mention.author}, {when(mention.merged_at)}
              </Row>
            )}
            {mention.state === "closed" && mention.closed_at && <Row label="Closed">{when(mention.closed_at)}</Row>}
          </>
        )}
      </Section>
      <div className="flex flex-col gap-2">
        <a href={mention.url} target="_blank" rel="noreferrer" className={buttonClass("secondary", "md", "w-fit")}>
          <ArrowUpRight size={13} className="text-n-text-2" />
          Open {ref} on GitHub
        </a>
        <p className="n-meta leading-[1.45] text-n-text-3">
          {commit
            ? "qbrix keeps what GitHub told it about this commit: its message, author and time. It never reads the code."
            : "qbrix keeps what GitHub told it about this pull request: its title, author, state and times. It never reads the code."}
        </p>
      </div>
      <AskAgent prompt={`Did ${mentionLabel(mention)} move ${loop.name}?`} />
    </>
  );
}
