"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cn } from "../lib/utils";
import { DiffChip, type ChangeDiff } from "./change";

export type ReviewChoice = "apply" | "keep" | "discard";

const CHOICES: { value: ReviewChoice; label: string }[] = [
  { value: "apply", label: "Apply" },
  { value: "keep", label: "Keep staged" },
  { value: "discard", label: "Discard" },
];

/** staged edits on the time rail, grouped by what applying them does */
export function ReviewRail({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("relative flex flex-col gap-3", className)}>
      <span aria-hidden className="absolute bottom-2 left-[15px] top-2 w-px bg-n-line" />
      {children}
    </div>
  );
}

/** a group's head on the rail: a ring for the cycle the edits start, a tick for what applies now */
export function ReviewAnchor({
  mark,
  title,
  caption,
  quiet = false,
  children,
}: {
  mark: "cycle" | "now";
  title: string;
  caption?: string;
  /** none of its edits apply */
  quiet?: boolean;
  /** under the caption: a refusal */
  children?: React.ReactNode;
}) {
  return (
    <div className="relative flex gap-3 pt-1">
      <span className="flex w-8 shrink-0 justify-center pt-0.5">
        <span
          aria-hidden
          className={cn(
            "relative rounded-full bg-n-surface",
            mark === "cycle" ? "size-[18px] border-2" : "mt-1 size-[9px]",
            mark === "cycle" ? (quiet ? "border-n-text-3" : "border-n-text-1") : quiet ? "bg-n-text-3" : "bg-n-text-1",
          )}
        />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className={cn("n-body font-medium", quiet ? "text-n-text-3" : "text-n-text-1")}>{title}</h3>
        {caption && <p className="n-meta text-n-text-2">{caption}</p>}
        {children}
      </div>
    </div>
  );
}

export function ReviewRefusal({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="mt-2 flex flex-col gap-1 rounded-n-panel bg-n-part-bg px-4 py-3">
      <p className="n-meta font-medium text-n-part-fg">Refused: nothing applies until this is fixed.</p>
      <p className="n-meta text-n-text-1">{children}</p>
    </div>
  );
}

/** one staged edit: what it changes, the tab it was made on, and what happens to it */
export function ReviewLine({
  verb,
  target,
  diff,
  tab,
  choice,
  onChoice,
}: {
  verb: string;
  target?: string;
  diff: ChangeDiff[];
  tab: { label: string; href: string };
  choice: ReviewChoice;
  onChoice: (choice: ReviewChoice) => void;
}) {
  const applies = choice === "apply";
  return (
    <div className="relative flex gap-3">
      <span className="flex w-8 shrink-0 justify-center pt-[18px]">
        <span
          aria-hidden
          className={cn(
            "size-[11px] rounded-full",
            choice === "apply" && "bg-n-new-fg",
            choice === "keep" && "border-[1.5px] border-n-new-fg bg-n-surface",
            choice === "discard" && "bg-n-text-3",
          )}
        />
      </span>
      <div
        className={cn(
          "flex min-w-0 flex-1 items-start gap-3 rounded-n-panel border px-4 py-3",
          applies ? "border-n-line" : "border-n-line-2",
        )}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className={cn("n-body truncate", applies ? "text-n-text-1" : "text-n-text-3")}>
            {verb}
            {target && <span className={applies ? "text-n-text-2" : "text-n-text-3"}> {target}</span>}
          </p>
          {diff.length > 0 && (
            <div className={cn("flex flex-wrap gap-1.5", !applies && "opacity-60")}>
              {diff.map((entry, at) => (
                <DiffChip key={`${entry.field}-${at}`} {...entry} />
              ))}
            </div>
          )}
        </div>
        <Link href={tab.href} className="n-meta mt-0.5 inline-flex shrink-0 items-center gap-0.5 text-n-text-3 hover:text-n-text-1">
          {tab.label}
          <ArrowUpRight size={12} />
        </Link>
        <ApplyChoice label={`${verb}${target ? ` ${target}` : ""}`} value={choice} onChange={onChoice} />
      </div>
    </div>
  );
}

/** Apply in plum, the colour of what waits on you; keeping and discarding are the neutral selection */
export function ApplyChoice({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ReviewChoice;
  onChange: (choice: ReviewChoice) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex shrink-0 gap-0.5 rounded-n-control border border-n-line p-px">
      {CHOICES.map((choice) => {
        const checked = choice.value === value;
        return (
          <button
            key={choice.value}
            type="button"
            role="radio"
            aria-checked={checked}
            onClick={() => onChange(choice.value)}
            className={cn(
              "n-meta rounded-n-chip px-2 py-[3px] leading-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-n-ink",
              checked
                ? choice.value === "apply"
                  ? "bg-n-new-bg font-medium text-n-new-fg"
                  : "bg-n-fill-2 font-medium text-n-text-1"
                : "text-n-text-3 hover:text-n-text-1",
            )}
          >
            {choice.label}
          </button>
        );
      })}
    </div>
  );
}
