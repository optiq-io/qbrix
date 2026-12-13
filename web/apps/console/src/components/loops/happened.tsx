"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@qbrix/ui/lib/utils";
import { Button, buttonClass } from "@qbrix/ui/components/button";
import { ActorMark } from "@qbrix/ui/components/entity";
import { RailSection } from "@qbrix/ui/components/object-page";
import { routes } from "@/config/routes";
import { asSentence } from "@/lib/change/refusal";
import type { FeedItem } from "@/lib/loop/happened";
import { useAnswer } from "../change/use-answer";
import { ResumeStep } from "../inbox/inbox-step";

type Card = Exclude<FeedItem, { kind: "line" }>;

const CARD = "flex flex-col gap-3 rounded-n-panel p-3";

function Sentence({ line, meta }: { line: string; meta: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <p className="n-body leading-[1.4] text-n-text-1">{line}</p>
      <p className="n-label truncate font-normal text-n-text-3">{meta}</p>
    </div>
  );
}

function AlertCard({ item, canEdit, now }: { item: Extract<Card, { kind: "alert" }>; canEdit: boolean; now: number }) {
  const [resuming, setResuming] = useState(false);
  return (
    <li className={cn(CARD, "bg-n-part-bg")}>
      <div className="flex gap-2">
        <ActorMark actor={{ kind: "qbrix" }} size={20} className="mt-0.5" />
        <Sentence line={item.line} meta={item.meta} />
      </div>
      {resuming ? (
        <ResumeStep alert={item.alert} now={now} onClose={() => setResuming(false)} />
      ) : (
        <div className="flex gap-2">
          {item.resumable && canEdit && <Button size="sm" onClick={() => setResuming(true)}>Resume</Button>}
          <Link href={routes.loop(item.alert.loop.key)} className={buttonClass("secondary", "sm")}>
            Open
          </Link>
        </div>
      )}
    </li>
  );
}

function AskCard({ item, canEdit }: { item: Extract<Card, { kind: "ask" }>; canEdit: boolean }) {
  const { approve, pending, refusalFor } = useAnswer();
  const refusal = refusalFor(item.entry.id);
  return (
    <li className={cn(CARD, "border border-n-line bg-n-surface")}>
      <div className="flex gap-2">
        <ActorMark actor={item.actor} size={20} className="mt-0.5" />
        <Sentence line={item.line} meta={item.meta} />
      </div>
      {refusal && <p className="n-meta text-n-part-fg">{asSentence(refusal.detail)}</p>}
      <div className="flex gap-2">
        {item.inline && canEdit && !refusal && (
          <Button size="sm" disabled={pending} onClick={() => approve(item.entry.id, false)}>
            Approve
          </Button>
        )}
        <Link href={routes.change(item.entry.id)} className={buttonClass("secondary", "sm")}>
          Open
        </Link>
      </div>
    </li>
  );
}

function Line({ item }: { item: Extract<FeedItem, { kind: "line" }> }) {
  return (
    <li className="flex gap-2 px-3">
      <ActorMark actor={item.actor} size={20} className="mt-0.5" />
      <Sentence line={item.line} meta={item.meta} />
    </li>
  );
}

export function Happened({ items, canEdit, now }: { items: FeedItem[]; canEdit: boolean; now: number }) {
  return (
    <>
      <RailSection title="What happened">
        {items.length === 0 ? (
          <p className="n-body text-n-text-2">Nothing has happened yet.</p>
        ) : (
          <ul className="-mx-3 flex flex-col gap-3">
            {items.map((item) => {
              if (item.kind === "alert") return <AlertCard key={item.key} item={item} canEdit={canEdit} now={now} />;
              if (item.kind === "ask") return <AskCard key={item.key} item={item} canEdit={canEdit} />;
              return <Line key={item.key} item={item} />;
            })}
          </ul>
        )}
      </RailSection>
      <Link
        href={routes.changes}
        className="n-meta mt-auto flex w-fit items-center gap-1 text-n-text-2 hover:text-n-text-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-n-ink"
      >
        All changes
        <ArrowRight size={12} aria-hidden />
      </Link>
    </>
  );
}
