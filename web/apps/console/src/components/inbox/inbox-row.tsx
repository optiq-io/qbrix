"use client";

import Link from "next/link";
import { ArrowRight, Check, Play, Undo2 } from "lucide-react";
import { cn } from "@qbrix/ui/lib/utils";
import { Button, buttonClass } from "@qbrix/ui/components/button";
import { ActorMark } from "@qbrix/ui/components/entity";
import { routes } from "@/config/routes";
import { isSelectable, type InboxRow } from "@/lib/inbox/item";
import { changeRowId } from "../change/use-keyboard";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-n-ink";

function Lines({ row, href }: { row: InboxRow; href?: string }) {
  return (
    <>
      <span className="flex items-center gap-1">
        {href ? (
          <Link href={href} className={cn("n-meta truncate text-n-text-3 hover:text-n-text-1", FOCUS)}>
            {row.loop}
          </Link>
        ) : (
          <span className="n-meta truncate text-n-text-3">{row.loop}</span>
        )}
        <span className="n-label ml-auto shrink-0 font-normal tabular-nums text-n-text-3">{row.time}</span>
      </span>
      <span
        className={cn(
          "n-body leading-[1.4]",
          row.section === "waiting" ? "font-medium text-n-text-1" : "text-n-text-2",
        )}
      >
        {row.line}
      </span>
      {row.sub && <span className="n-meta truncate text-n-text-3">{row.sub}</span>}
      {row.kind === "alert" && row.ended && (
        <span className="n-meta flex items-center gap-1 text-n-text-3">
          <Check size={12} aria-hidden className="shrink-0 text-n-ok-fg" />
          {row.ended}
        </span>
      )}
    </>
  );
}

export function OpenLoop({ loopKey, size = "sm" }: { loopKey: string; size?: "sm" | "md" }) {
  return (
    <Link href={routes.loop(loopKey)} className={buttonClass("secondary", size, "w-fit")}>
      Open loop
      <ArrowRight size={12} />
    </Link>
  );
}

export function InboxRowView({
  row,
  selected,
  action,
  onSelect,
  onAction,
  children,
}: {
  row: InboxRow;
  selected: boolean;
  action?: "undo" | "resume" | "open";
  onSelect?: () => void;
  onAction?: () => void;
  children?: React.ReactNode;
}) {
  const selectable = isSelectable(row);
  return (
    <li id={changeRowId(row.key)} className={cn("flex flex-col gap-2 rounded-n-panel", selected && "bg-n-fill-2")}>
      <div className={cn("flex gap-2 rounded-n-panel px-3 py-2", selectable && !selected && "hover:bg-n-fill-1")}>
        <ActorMark actor={row.actor} size={20} className="mt-0.5" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {selectable ? (
            <button
              type="button"
              aria-pressed={selected}
              onClick={onSelect}
              className={cn("flex flex-col gap-1 rounded-n-control text-left", FOCUS)}
            >
              <Lines row={row} />
            </button>
          ) : (
            <Lines row={row} href={row.kind === "alert" ? routes.loop(row.alert.loop.key) : undefined} />
          )}
          {action === "open" && row.kind === "alert" && (
            <div className="pt-0.5">
              <OpenLoop loopKey={row.alert.loop.key} />
            </div>
          )}
          {action && action !== "open" && !children && (
            <div className="pt-0.5">
              <Button variant="secondary" size="sm" onClick={onAction}>
                {action === "undo" ? <Undo2 size={12} /> : <Play size={12} />}
                {action === "undo" ? "Undo" : "Resume"}
              </Button>
            </div>
          )}
        </div>
      </div>
      {children && <div className="px-3 pb-3">{children}</div>}
    </li>
  );
}
