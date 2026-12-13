"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Play, Plus, X } from "lucide-react";
import { cn } from "@qbrix/ui/lib/utils";
import { Button } from "@qbrix/ui/components/button";
import { OPTION_FILL, optionTone } from "@qbrix/ui/components/entity";
import { CONTROL } from "@qbrix/ui/components/field";
import { routes } from "@/config/routes";
import { loops } from "@/lib/api/loops";
import type { Loop, LoopPreview, LoopPreviewReason } from "@/lib/api/types";
import { OPERATOR_LABEL, rolloutLine, scheduleLine } from "@/lib/loop/delivery";
import { percent } from "@/lib/loop/fact";
import { previewBody, previewRows, type PreviewRow } from "@/lib/loop/preview";

const INPUT = cn(CONTROL, "n-mono rounded-[5px] px-2 py-[5px]");

const REASON: Record<LoopPreviewReason, string> = {
  live: "Live · the engine decides",
  committed: "Committed",
  outside_delivery: "Outside delivery",
  draft: "Draft",
  paused: "Paused",
  retired: "Retired",
};

/** what select would answer for a request, opened from the header; a viewer's only action */
export function Preview({ loop }: { loop: Loop }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  return (
    <>
      <Button
        ref={buttonRef}
        variant="secondary"
        size="sm"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Play size={13} />
        Preview
      </Button>
      {open && <PreviewPanel loop={loop} onClose={close} />}
    </>
  );
}

function PreviewPanel({ loop, onClose }: { loop: Loop; onClose: () => void }) {
  const titleId = useId();
  const unitId = useId();
  const unitRef = useRef<HTMLInputElement>(null);
  const [unit, setUnit] = useState("");
  const [rows, setRows] = useState<PreviewRow[]>(() => previewRows(loop));
  const [added, setAdded] = useState(0);
  const preview = useMutation({ mutationFn: () => loops.preview(loop.key, previewBody(unit, rows, loop)) });
  const { reset } = preview;

  useEffect(() => {
    unitRef.current?.focus();
  }, []);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  function edit(id: string, change: Partial<PreviewRow>) {
    reset();
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...change } : row)));
  }

  function add() {
    reset();
    setRows((current) => [...current, { id: `added:${added}`, name: "", value: "", prefilled: false }]);
    setAdded(added + 1);
  }

  return (
    <section
      role="dialog"
      aria-labelledby={titleId}
      className="absolute right-4 top-[calc(100%+8px)] z-30 flex w-[380px] flex-col gap-3 rounded-n-panel border border-n-line bg-n-surface p-4 shadow-[0_12px_40px_#0000002a]"
    >
      <div className="flex items-center gap-2">
        <h2 id={titleId} className="text-[14px] font-semibold leading-[1.4] text-n-text-1">
          Preview a request
        </h2>
        <span className="n-mono ml-auto text-[11px] text-n-text-3">esc</span>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="text-n-text-3 hover:text-n-text-1 focus-visible:outline-2 focus-visible:outline-n-ink"
        >
          <X size={14} />
        </button>
      </div>
      <p className="n-meta text-n-text-3">What select would answer for this request, now. Nothing is recorded.</p>

      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (unit.trim()) preview.mutate();
        }}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor={unitId} className="n-label font-normal text-n-text-3">
            Unit
          </label>
          <input
            id={unitId}
            ref={unitRef}
            className={INPUT}
            placeholder="user_8812"
            autoComplete="off"
            spellCheck={false}
            value={unit}
            onChange={(event) => {
              reset();
              setUnit(event.target.value);
            }}
          />
        </div>

        <div className="flex flex-col gap-1">
          <div className="n-label flex font-normal text-n-text-3">
            <span>Properties</span>
            <span className="ml-auto">from the context and the audience</span>
          </div>
          {rows.map((row) => (
            <div key={row.id} className="flex gap-1.5">
              {row.prefilled ? (
                <span className="n-mono w-[120px] shrink-0 truncate rounded-[5px] bg-n-fill-1 px-2 py-[5px] text-n-text-2">
                  {row.name}
                </span>
              ) : (
                <input
                  aria-label="Property name"
                  className={cn(INPUT, "w-[120px] shrink-0")}
                  placeholder="name"
                  spellCheck={false}
                  value={row.name}
                  onChange={(event) => edit(row.id, { name: event.target.value })}
                />
              )}
              <input
                aria-label={row.name ? `${row.name} value` : "Property value"}
                className={INPUT}
                placeholder="empty"
                spellCheck={false}
                value={row.value}
                onChange={(event) => edit(row.id, { value: event.target.value })}
              />
            </div>
          ))}
          <div className="flex items-center pt-1">
            <button
              type="button"
              onClick={add}
              className="n-meta inline-flex items-center gap-1 text-n-text-2 hover:text-n-text-1 focus-visible:outline-2 focus-visible:outline-n-ink"
            >
              <Plus size={12} className="text-n-text-3" />
              Property
            </button>
            <Button type="submit" size="sm" className="ml-auto" disabled={!unit.trim() || preview.isPending}>
              Preview
            </Button>
          </div>
        </div>
      </form>

      {preview.data && <Answer loop={loop} answer={preview.data} />}
    </section>
  );
}

function Answer({ loop, answer }: { loop: Loop; answer: LoopPreview }) {
  return (
    <div aria-live="polite" className="n-meta flex flex-col gap-2.5 rounded-[6px] bg-n-fill-1 p-3">
      <div className="flex items-center gap-2 text-n-text-2">
        {answer.reason === "live" && <span aria-hidden className="size-1.5 rounded-full bg-n-ok-fg" />}
        {REASON[answer.reason]}
      </div>

      {answer.option && (
        <div className="flex items-center gap-2 text-n-text-3">
          Gets
          <Token>{answer.option.name}</Token>
          {answer.reason === "committed" ? "the committed option" : "the fallback"}
        </div>
      )}

      {answer.share && <Shares options={answer.share.options} />}

      {answer.excluded_by && (
        <div className="flex flex-col gap-1.5">
          <span className="text-n-text-3">Left out by</span>
          <Exclusion loop={loop} excludedBy={answer.excluded_by} />
          <Link
            href={routes.loopDelivery(loop.key)}
            className="inline-flex items-center gap-1 self-start pt-1 font-medium text-n-text-1 hover:underline focus-visible:outline-2 focus-visible:outline-n-ink"
          >
            Show on Delivery
            <ArrowRight size={12} />
          </Link>
        </div>
      )}

      {answer.defaults && answer.defaults.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-[5px] bg-n-part-bg px-2 py-1.5 text-n-part-fg">
          Learned as its default
          {answer.defaults.map((name) => (
            <span key={name} className="n-mono rounded-n-chip bg-n-surface px-1.5">
              {name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Shares({ options }: { options: NonNullable<LoopPreview["share"]>["options"] }) {
  const ranked = [...options].sort((a, b) => (b.share ?? -1) - (a.share ?? -1)).map((option) => option.key);
  return (
    <>
      <span className="n-label font-normal text-n-text-3">Share of decisions · last 24 hours</span>
      {options.map((option) => (
        <div key={option.key} className="flex items-center gap-2">
          <span className="w-[100px] shrink-0 truncate text-n-text-1">{option.name}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-[2px] bg-n-viz-track">
            {option.share !== null && (
              <span
                className={cn("block h-full rounded-[2px]", OPTION_FILL[optionTone(ranked.indexOf(option.key))])}
                style={{ width: percent(option.share) }}
              />
            )}
          </span>
          <span className="w-9 shrink-0 text-right tabular-nums text-n-text-1">
            {option.share === null ? "—" : percent(option.share)}
          </span>
        </div>
      ))}
    </>
  );
}

function Exclusion({ loop, excludedBy }: { loop: Loop; excludedBy: NonNullable<LoopPreview["excluded_by"]> }) {
  const { part, condition } = excludedBy;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {part === "audience" && (
        <>
          <span className="font-medium text-n-text-1">Audience</span>
          {condition && (
            <>
              <Token>{condition.property}</Token>
              <span className="text-n-text-2">{OPERATOR_LABEL[condition.operator]}</span>
              <Token>{Array.isArray(condition.value) ? condition.value.join(", ") : String(condition.value)}</Token>
            </>
          )}
        </>
      )}
      {part === "rollout" && (
        <>
          <span className="font-medium text-n-text-1">Rollout</span>
          <Token>{rolloutLine(loop.delivery.rollout)}</Token>
        </>
      )}
      {part === "schedule" && (
        <>
          <span className="font-medium text-n-text-1">Schedule</span>
          <Token>{scheduleLine(loop.delivery.schedule)}</Token>
        </>
      )}
    </div>
  );
}

function Token({ children }: { children: React.ReactNode }) {
  return <span className="rounded-n-chip bg-n-surface px-1.5 py-px font-medium text-n-text-1">{children}</span>;
}
