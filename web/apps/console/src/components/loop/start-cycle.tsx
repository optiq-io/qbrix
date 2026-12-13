"use client";

import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, RefreshCw, Undo2, X } from "lucide-react";
import { Button, IconButton } from "@qbrix/ui/components/button";
import { MonoField, TextArea, TextField } from "@qbrix/ui/components/field";
import { Picker, type PickerOption } from "@qbrix/ui/components/picker";
import { StateBadge } from "@qbrix/ui/components/state";
import { cn } from "@qbrix/ui/lib/utils";
import { engines } from "@/lib/api/engines";
import { loops } from "@/lib/api/loops";
import { queryKeys } from "@/lib/api/query-keys";
import type { ApiError, CycleStartBody, Loop, LoopResults } from "@/lib/api/types";
import {
  droppedFallback,
  nextCycleRows,
  nextFallback,
  startConsequence,
  startCycleBody,
  type NextCycleRow,
  type StartDraft,
  type StartErrors,
} from "@/lib/loop/cycle";
import { engineLabel } from "@/lib/loop/engine";
import { fallbackName, percent } from "@/lib/loop/fact";
import { isFilled, optionKeys, type RowErrors } from "@/lib/loop/new-loop";
import { useNewCycle } from "./new-cycle";
import { StagedPanel } from "./staged-action";

const GRID = "grid grid-cols-[minmax(0,1.1fr)_minmax(0,0.8fr)_minmax(0,1.6fr)_80px] items-start gap-4";

function majorSpec(name: string, version: string): string {
  return `${name}:${version.split(".")[0]}`;
}

function engineOptions(listed: { name: string; title: string; latest: string }[], current: string, version: string, number: number) {
  const options: PickerOption<string>[] = listed.map((engine) => ({
    value: majorSpec(engine.name, engine.latest),
    label: `${engine.title} ${engine.latest}`,
  }));
  if (!options.some((option) => option.value === current)) {
    options.unshift({ value: current, label: engineLabel(current, version) });
  }
  return options.map((option) => (option.value === current ? { ...option, hint: `as in cycle ${number}` } : option));
}

function placed(error: ApiError): StartErrors | null {
  if (error.code !== "INVALID_LOOP") return null;
  const message = `${error.detail.charAt(0).toUpperCase()}${error.detail.slice(1)}.`;
  if (error.detail.includes("fallback")) return { fallback: message };
  if (error.detail.includes("reset the cycle")) return { form: message };
  if (error.detail.includes("option")) return { options: message };
  return null;
}

export function StartCycle({
  loop,
  results,
  onCancel,
  onDone,
}: {
  loop: Loop;
  results: LoopResults | undefined;
  onCancel: () => void;
  onDone: () => void;
}) {
  const current = loop.cycle?.number ?? 0;
  const currentEngine = loop.cycle?.engine ?? loop.engine;
  const [draft, setDraft] = useState<StartDraft>(() => ({
    rows: nextCycleRows(loop),
    engine: currentEngine,
    fallback: null,
  }));
  const [errors, setErrors] = useState<StartErrors>({});
  const [reason, setReason] = useState("");
  const nextRow = useRef(1);

  const listed = useQuery({ queryKey: queryKeys.engines.all, queryFn: engines.list, staleTime: Infinity });
  const engineChoices = useMemo(
    () => engineOptions(listed.data ?? [], currentEngine, loop.cycle?.engine_version ?? "", current),
    [listed.data, currentEngine, loop.cycle?.engine_version, current],
  );

  const start = useNewCycle({
    loopKey: loop.key,
    send: (body: CycleStartBody) => loops.startCycle(loop.key, body),
    onDone,
    onInvalid: (error) => {
      const found = placed(error);
      if (found) setErrors(found);
      return found !== null;
    },
  });

  const keys = optionKeys(draft.rows);
  const shares = new Map(results?.share?.options.map((option) => [option.key, option.share]) ?? []);
  const keptRows = draft.rows.filter((row) => !row.dropped && (row.existing || isFilled(row)));
  const fallback = nextFallback(draft, loop);
  const fallbackChoices = keptRows.flatMap((row) => {
    const key = keys.get(row.id);
    return key && row.name.trim() ? [{ value: key, label: row.name.trim() }] : [];
  });
  const fallbackLabel = fallbackChoices.find((choice) => choice.value === fallback)?.label;
  const engineChanged = draft.engine !== currentEngine;
  const { title, body } = startConsequence({
    current,
    count: keptRows.length,
    fallback: fallback !== null && fallback !== loop.fallback ? fallbackLabel : undefined,
    engine: engineChanged ? engineChoices.find((choice) => choice.value === draft.engine)?.label : undefined,
  });

  const editRow = (id: string, patch: Partial<NextCycleRow>, field?: keyof RowErrors) => {
    setDraft((was) => ({ ...was, rows: was.rows.map((row) => (row.id === id ? { ...row, ...patch } : row)) }));
    setErrors(({ form: _, options: __, rows, ...rest }) => {
      if (!field || !rows?.[id]) return { ...rest, rows };
      const { [field]: _cleared, ...rowRest } = rows[id];
      return { ...rest, rows: { ...rows, [id]: rowRest } };
    });
  };

  const addRow = () => {
    const id = `new-${nextRow.current}`;
    nextRow.current += 1;
    setDraft((was) => ({
      ...was,
      rows: [...was.rows, { id, name: "", key: null, config: "", existing: false, dropped: false }],
    }));
  };

  const removeRow = (id: string) => {
    setDraft((was) => ({ ...was, rows: was.rows.filter((row) => row.id !== id) }));
    setErrors(({ form: _, options: __, ...rest }) => rest);
  };

  const submit = () => {
    const checked = startCycleBody(draft, loop, reason);
    if (checked.errors) setErrors(checked.errors);
    else start.mutate(checked.body);
  };

  const fallbackHint =
    droppedFallback(draft, loop, current + 1) ??
    (fallback !== null && fallback !== loop.fallback ? `was ${fallbackName(loop)}` : undefined);

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="n-body font-medium text-n-text-1">Cycle {current + 1}</h2>
          <span className="n-meta text-n-text-3">starts with these options, at an even split</span>
        </div>
        <div className="rounded-n-panel border border-n-line">
          <div className={`${GRID} rounded-t-n-panel border-b border-n-line-2 bg-n-bg px-3 py-2 n-label font-normal text-n-text-3`}>
            <span>Option</span>
            <span>Key</span>
            <span>Config</span>
            <span>Share now</span>
          </div>
          {draft.rows.map((row, at) =>
            row.existing ? (
              <div key={row.id} className={`${GRID} border-b border-n-line-2 px-3 py-2.5`}>
                <div className="flex min-w-0 items-center gap-1.5">
                  <IconButton
                    aria-label={`${row.dropped ? "Keep" : "Drop"} ${row.name}`}
                    title={row.dropped ? "Keep it" : "Drop it from the next cycle"}
                    onClick={() => editRow(row.id, { dropped: !row.dropped })}
                    className="-my-1.5 size-6 shrink-0 text-n-text-3"
                  >
                    {row.dropped ? <Undo2 size={12} /> : <X size={12} />}
                  </IconButton>
                  <span className={cn("n-body truncate", row.dropped ? "text-n-text-3 line-through" : "text-n-text-1")}>
                    {row.name}
                  </span>
                </div>
                <span className={cn("n-mono truncate", row.dropped ? "text-n-text-3" : "text-n-text-2")}>{row.key}</span>
                <span className={cn("n-mono truncate", row.dropped ? "text-n-text-3" : "text-n-text-2")}>{row.config}</span>
                <span className={cn("n-meta tabular-nums", row.dropped ? "text-n-text-3" : "text-n-text-1")}>
                  {row.dropped ? "dropped" : shareNow(shares.get(row.key ?? ""))}
                </span>
              </div>
            ) : (
              <div key={row.id} className={`${GRID} border-b border-n-line-2 bg-n-fill-1 px-3 py-1.5`}>
                <div className="flex min-w-0 items-start gap-1.5">
                  <IconButton
                    aria-label={`Remove option ${at + 1}`}
                    onClick={() => removeRow(row.id)}
                    className="mt-1 size-6 shrink-0 text-n-text-3"
                  >
                    <X size={12} />
                  </IconButton>
                  <TextField
                    hideLabel
                    label={`Option ${at + 1} name`}
                    placeholder="Option name"
                    maxLength={255}
                    value={row.name}
                    error={errors.rows?.[row.id]?.name}
                    className="min-w-0 flex-1"
                    onChange={(event) => editRow(row.id, { name: event.target.value }, "name")}
                  />
                </div>
                <MonoField
                  hideLabel
                  label={`Option ${at + 1} key`}
                  placeholder="key"
                  value={keys.get(row.id) ?? ""}
                  error={errors.rows?.[row.id]?.key}
                  onChange={(event) => editRow(row.id, { key: event.target.value || null }, "key")}
                />
                <MonoField
                  multiline
                  hideLabel
                  rows={1}
                  label={`Option ${at + 1} config`}
                  placeholder={'{ "headline": "Free returns" }'}
                  value={row.config}
                  error={errors.rows?.[row.id]?.config}
                  onChange={(event) => editRow(row.id, { config: event.target.value }, "config")}
                />
                <StateBadge state="new" className="mt-2">
                  New
                </StateBadge>
              </div>
            ),
          )}
          <div className="flex items-center justify-between gap-2 px-1.5 py-1">
            <Button variant="quiet" size="sm" onClick={addRow} className="text-n-text-3">
              <Plus size={13} />
              Add option
            </Button>
            <span className="n-meta px-2 text-n-text-3">
              or ask your agent: &ldquo;add an option to {loop.key}&rdquo;
            </span>
          </div>
        </div>
        {errors.options && <p className="n-meta text-n-no-fg">{errors.options}</p>}
      </section>

      <div className="grid grid-cols-2 gap-4">
        <Picker
          label="Engine"
          value={draft.engine}
          options={engineChoices}
          onChange={(engine) => {
            setDraft((was) => ({ ...was, engine }));
            setErrors(({ form: _, ...rest }) => rest);
          }}
          className="max-w-[280px]"
        />
        <Picker
          label="Fallback"
          value={fallback}
          options={fallbackChoices}
          placeholder="Choose the fallback"
          hint={fallbackHint}
          error={errors.fallback}
          onChange={(key) => {
            setDraft((was) => ({ ...was, fallback: key }));
            setErrors(({ fallback: _, ...rest }) => rest);
          }}
          className="max-w-[280px]"
        />
      </div>

      {errors.form && <p className="n-meta text-n-no-fg">{errors.form}</p>}

      <StagedPanel
        title={title}
        field={
          <TextArea
            label="Reason, optional"
            rows={2}
            value={reason}
            disabled={start.isPending}
            onChange={(event) => setReason(event.target.value)}
          />
        }
        action={
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="secondary" disabled={start.isPending} onClick={onCancel}>
              Cancel
            </Button>
            <Button disabled={start.isPending} onClick={submit}>
              <RefreshCw size={13} />
              {start.isPending ? "Starting" : `Start cycle ${current + 1}`}
            </Button>
          </div>
        }
      >
        {body}
      </StagedPanel>
    </div>
  );
}

function shareNow(share: number | null | undefined): string {
  return share === null || share === undefined ? "—" : percent(share);
}
