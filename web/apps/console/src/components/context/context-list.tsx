"use client";

import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { Button, IconButton } from "@qbrix/ui/components/button";
import { cn } from "@qbrix/ui/lib/utils";
import type { ContextSchema, LoopContextRead } from "@/lib/api/types";
import {
  PROPERTY_TYPES,
  readOf,
  rowOf,
  rowProperty,
  sameProperty,
  sentRow,
  WHOLE_CONTEXT,
  type ContextRow,
  type ContextRowErrors,
  type PropertyType,
  type ReadTone,
} from "@/lib/loop/context";

const GRID = "grid grid-cols-[16px_minmax(0,0.9fr)_120px_minmax(0,1.8fr)_minmax(0,0.9fr)] items-center gap-3";

const TONE: Record<ReadTone, string> = { ok: "bg-n-ok-fg", part: "bg-n-part-fg", none: "bg-n-viz-2" };

type Listed = { id: string; name: string; row: ContextRow | undefined; declared: boolean };

/** every property the engine could learn from: the declared ones, the ones the app sends, and the ones
    being declared by hand; the ticked ones are `rows`, in this order */
function listed(rows: ContextRow[], declared: ContextSchema | null, read: LoopContextRead | null | undefined): Listed[] {
  const names = new Set<string>();
  const out: Listed[] = [];
  const push = (name: string, isDeclared: boolean) => {
    if (names.has(name)) return;
    names.add(name);
    const id = `context:${name}`;
    out.push({ id, name, row: rows.find((row) => row.id === id), declared: isDeclared });
  };
  for (const property of declared ?? []) push(property.name, true);
  for (const sent of read?.undeclared ?? []) push(sent.name, false);
  for (const row of rows) {
    if (row.id === `context:${row.name}`) push(row.name, false);
    else out.push({ id: row.id, name: row.name, row, declared: false });
  }
  return out;
}

export function ContextList({
  rows,
  declared,
  read,
  errors,
  addLabel,
  prompt,
  newRowId,
  onChange,
}: {
  rows: ContextRow[];
  /** what the loop declares now, to tell an edit from what stays */
  declared: ContextSchema | null;
  /** null where nothing is recorded yet, as on a draft */
  read: LoopContextRead | null | undefined;
  errors: Record<string, ContextRowErrors> | undefined;
  addLabel: string;
  prompt?: string;
  newRowId: () => string;
  onChange: (rows: ContextRow[]) => void;
}) {
  const items = listed(rows, declared, read);
  const ordered = (next: Map<string, ContextRow>) =>
    items.flatMap((item) => (next.has(item.id) ? [next.get(item.id) as ContextRow] : [])).concat(
      [...next.values()].filter((row) => !items.some((item) => item.id === row.id)),
    );
  const current = () => new Map(rows.map((row) => [row.id, row]));

  const tick = (item: Listed) => {
    const next = current();
    if (next.has(item.id)) next.delete(item.id);
    else {
      const was = declared?.find((property) => property.name === item.name);
      next.set(item.id, was ? rowOf(was) : sentRow(item.name));
    }
    onChange(ordered(next));
  };
  const edit = (row: ContextRow, patch: Partial<ContextRow>) => {
    const next = current();
    next.set(row.id, { ...row, ...patch });
    onChange(ordered(next));
  };
  const add = () => onChange([...rows, { id: newRowId(), name: "", type: null, values: [], min: "", max: "" }]);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="rounded-n-panel border border-n-line">
        {items.map((item) => {
          const was = declared?.find((property) => property.name === item.name) ?? null;
          return (
            <PropertyRow
              key={item.id}
              item={item}
              typed={item.id !== `context:${item.name}`}
              staged={item.row ? !sameProperty(rowProperty(item.row), was) : was !== null}
              read={readOf(item.name, Boolean(item.row), read)}
              errors={errors?.[item.id]}
              onTick={() => tick(item)}
              onEdit={(patch) => item.row && edit(item.row, patch)}
            />
          );
        })}
        <div className="flex items-center justify-between gap-2 px-1.5 py-1">
          <Button variant="quiet" size="sm" onClick={add} className="text-n-text-2">
            <Plus size={13} />
            {addLabel}
          </Button>
          {prompt && <span className="n-meta px-2 text-n-text-3">{prompt}</span>}
        </div>
      </div>
      {errors?.[WHOLE_CONTEXT]?.width && <p className="n-label font-normal text-n-no-fg">{errors[WHOLE_CONTEXT].width}</p>}
    </div>
  );
}

function PropertyRow({
  item,
  typed,
  staged,
  read,
  errors,
  onTick,
  onEdit,
}: {
  item: Listed;
  /** declared by hand, so its name is typed too */
  typed: boolean;
  staged: boolean;
  read: { text: string; tone: ReadTone };
  errors: ContextRowErrors | undefined;
  onTick: () => void;
  onEdit: (patch: Partial<ContextRow>) => void;
}) {
  const { row } = item;
  const ticked = Boolean(row);
  // a row just ticked isn't wrong yet: its type and values are still to come, and their placeholders ask for them
  const problems = [errors?.name, row && row.values.length > 0 ? errors?.values : undefined, errors?.range].filter(Boolean);
  const label = item.name || "the new property";

  return (
    <div className={cn("border-b border-n-line-2 px-3 py-2", staged ? "bg-n-new-bg" : "bg-n-surface")}>
      <div className={GRID}>
        <label className="relative flex size-4 cursor-pointer items-center justify-center">
          <input
            type="checkbox"
            checked={ticked}
            onChange={onTick}
            aria-label={`Learn from ${label}`}
            className="peer sr-only"
          />
          <span
            aria-hidden
            className={cn(
              "flex size-3.5 items-center justify-center rounded-[3px] border peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-n-ink",
              ticked ? (staged ? "border-n-new-fg bg-n-new-fg" : "border-n-ink bg-n-ink") : "border-n-line bg-n-surface",
            )}
          >
            {ticked && <Check size={10} strokeWidth={3} className="text-n-on-ink" />}
          </span>
        </label>

        {typed && row ? (
          <input
            autoFocus={!row.name}
            aria-label="Property name"
            placeholder="name"
            value={row.name}
            aria-invalid={errors?.name ? true : undefined}
            onChange={(event) => onEdit({ name: event.target.value })}
            className="n-mono min-w-0 rounded-n-chip border border-n-line bg-n-surface px-1.5 py-0.5 text-n-text-1 outline-none focus:border-n-text-1 aria-invalid:border-n-no-fg"
          />
        ) : (
          <span className={cn("n-mono truncate", ticked ? "text-n-text-1" : "text-n-text-2", item.declared && !ticked && "line-through")}>
            {item.name}
          </span>
        )}

        {row ? (
          <select
            aria-label={`How the app sends ${label}`}
            value={row.type ?? ""}
            onChange={(event) => onEdit({ type: event.target.value as PropertyType })}
            className={cn(
              "n-meta w-fit rounded-n-chip border border-n-line bg-n-surface py-0.5 pl-1.5 pr-1 outline-none focus:border-n-text-1 aria-invalid:border-n-no-fg",
              row.type ? "text-n-text-1" : "text-n-text-3",
            )}
          >
            <option value="" disabled>
              Type
            </option>
            {PROPERTY_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        ) : (
          <span />
        )}

        {row ? <Values row={row} label={label} errors={errors} onEdit={onEdit} /> : <span />}

        <span className="flex min-w-0 items-center justify-end gap-1.5">
          <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", TONE[read.tone])} />
          <span className={cn("n-meta truncate", read.tone === "part" ? "text-n-part-fg" : "text-n-text-2")}>
            {read.text}
          </span>
        </span>
      </div>
      {problems.length > 0 && <p className="n-label mt-1 pl-7 font-normal text-n-no-fg">{problems.join(" ")}</p>}
    </div>
  );
}

function Values({
  row,
  label,
  errors,
  onEdit,
}: {
  row: ContextRow;
  label: string;
  errors: ContextRowErrors | undefined;
  onEdit: (patch: Partial<ContextRow>) => void;
}) {
  const [draft, setDraft] = useState("");

  if (row.type === "boolean") return <span className="n-meta text-n-text-3">true or false</span>;
  if (row.type === "numeric") {
    const bound = (which: "min" | "max") => (
      <input
        aria-label={`${which === "min" ? "Lowest" : "Highest"} ${label}`}
        inputMode="decimal"
        placeholder={which}
        value={row[which]}
        aria-invalid={errors?.range ? true : undefined}
        onChange={(event) => onEdit({ [which]: event.target.value })}
        className="n-mono w-20 rounded-n-chip border border-n-line bg-n-surface px-1.5 py-0.5 text-n-text-1 outline-none focus:border-n-text-1 aria-invalid:border-n-no-fg"
      />
    );
    return (
      <span className="flex items-center gap-1.5">
        {bound("min")}
        <span className="n-meta text-n-text-3">to</span>
        {bound("max")}
      </span>
    );
  }
  if (row.type !== "categorical") return <span />;

  const commit = () => {
    const values = draft
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    if (values.length > 0) onEdit({ values: [...row.values, ...values] });
    setDraft("");
  };

  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1">
      {row.values.map((value, at) => (
        <span key={`${value}-${at}`} className="inline-flex items-center gap-1 rounded-full bg-n-fill-2 py-0.5 pl-2 pr-1">
          <span className="n-mono text-n-text-1">{value}</span>
          <IconButton
            aria-label={`Remove ${value} from ${label}`}
            onClick={() => onEdit({ values: row.values.filter((_, index) => index !== at) })}
            className="size-4 text-n-text-3"
          >
            <X size={10} />
          </IconButton>
        </span>
      ))}
      <input
        aria-label={`Add a value of ${label}`}
        placeholder={row.values.length === 0 ? "values the app sends" : "add"}
        value={draft}
        aria-invalid={errors?.values && row.values.length > 0 ? true : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            commit();
          } else if (event.key === "Backspace" && !draft && row.values.length > 0) {
            onEdit({ values: row.values.slice(0, -1) });
          }
        }}
        className="n-mono min-w-16 flex-1 bg-transparent px-1 py-0.5 text-n-text-1 outline-none placeholder:text-n-text-3 aria-invalid:placeholder:text-n-no-fg"
      />
    </span>
  );
}
