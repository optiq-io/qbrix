"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Circle, CircleDot, Pencil, Plus, Undo2, X } from "lucide-react";
import { Button, IconButton } from "@qbrix/ui/next/button";
import { ActorRef } from "@qbrix/ui/next/entity";
import { MonoField, TextArea, TextField } from "@qbrix/ui/next/field";
import { Picker } from "@qbrix/ui/next/picker";
import { StagedTag } from "@qbrix/ui/next/staged";
import { cn } from "@qbrix/ui/lib/utils";
import { Fact, Section } from "@/components/next/loop-form/section";
import { CreateMetricDialog } from "@/components/next/metric/create-metric-dialog";
import { auth } from "@/lib/api/auth";
import { metrics } from "@/lib/api/metrics";
import { queryKeys } from "@/lib/api/query-keys";
import type { Loop, LoopResults, MetricType } from "@/lib/api/types";
import { engineLabel } from "@/lib/loop/cycle";
import { activeEdits, editId, editsBody, editTab, refusalPart, refusalText, stagedKeys, type StagedEdit } from "@/lib/loop/edits";
import { percent, windowLabel } from "@/lib/loop/fact";
import { metricTypeLabel, usedBy } from "@/lib/metric/new-metric";
import type { OptionRow, RowErrors } from "@/lib/loop/new-loop";
import { useStagedEdits, type EditsCheck } from "./staged-edits";
import { TitleLine } from "./title-line";

const GRID = "grid grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,1.7fr)_80px] items-start gap-4";
const CYCLE_CAPTION = "A new metric starts a new cycle, which learns from it from scratch.";

function find<K extends StagedEdit["kind"]>(edits: StagedEdit[], kind: K) {
  return edits.find((edit): edit is Extract<StagedEdit, { kind: K }> => edit.kind === kind);
}

export function BriefTab({
  loop,
  results,
  check,
  canEdit,
}: {
  loop: Loop;
  results: LoopResults | undefined;
  /** the bar's check: a refusal of the brief or the cycle shows here too */
  check: EditsCheck;
  canEdit: boolean;
}) {
  const editable = canEdit && loop.state !== "retired";
  const { edits } = useStagedEdits();
  const refusal = check.refusal && ["brief", "cycle"].includes(refusalPart(check.refusal) ?? "") ? check.refusal : undefined;

  return (
    <div className="flex flex-col gap-8">
      <TitleLine loop={loop} />
      {refusal && (
        <p role="alert" className="n-meta rounded-n-panel bg-n-part-bg px-4 py-3 text-n-text-1">
          <span className="font-medium text-n-part-fg">Refused: </span>
          {refusalText(refusal)}
        </p>
      )}
      <Purpose loop={loop} editable={editable} staged={find(edits, "purpose")} />
      <Options loop={loop} results={results} editable={editable} />
      <MetricPart loop={loop} editable={editable} staged={find(edits, "metric")} />
      <Section title="Engine and context">
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <Fact label="Engine" value={engineLabel(loop.cycle?.engine ?? loop.engine, loop.cycle?.engine_version)} />
          <Fact
            label="Context"
            value={loop.context?.length ? loop.context.map((property) => property.name).join(", ") : "none"}
            quiet={!loop.context?.length}
          />
        </div>
      </Section>
      <Owner loop={loop} editable={editable} staged={find(edits, "owner")} />
    </div>
  );
}

function Purpose({
  loop,
  editable,
  staged,
}: {
  loop: Loop;
  editable: boolean;
  staged: Extract<StagedEdit, { kind: "purpose" }> | undefined;
}) {
  const { stage, unstage } = useStagedEdits();
  const [editing, setEditing] = useState<string | null>(null);
  const value = staged?.purpose ?? loop.purpose;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 className="n-body font-semibold text-n-text-1">Purpose</h2>
        {staged && <StagedTag />}
      </div>
      {editing !== null ? (
        <TextArea
          hideLabel
          autoFocus
          label="Purpose"
          rows={2}
          value={editing}
          onBlur={() => setEditing(null)}
          onChange={(event) => {
            const purpose = event.target.value;
            setEditing(purpose);
            if (purpose.trim() === loop.purpose.trim()) unstage("purpose");
            else stage({ kind: "purpose", purpose });
          }}
        />
      ) : (
        <div className="flex items-start gap-3 px-3">
          <p className={cn("n-body min-w-0 flex-1 whitespace-pre-wrap", value ? "text-n-text-1" : "text-n-text-3")}>
            {value || "No purpose yet."}
          </p>
          {editable && (
            <IconButton aria-label="Edit the purpose" onClick={() => setEditing(value)} className="-my-1 text-n-text-3">
              <Pencil size={13} />
            </IconButton>
          )}
        </div>
      )}
      {staged && editing === null && (
        <p className="n-meta px-3">
          <span className="text-n-new-fg">Was </span>
          <span className="text-n-text-2">{loop.purpose ? `“${loop.purpose}”` : "empty"}</span>
        </p>
      )}
    </section>
  );
}

function Options({ loop, results, editable }: { loop: Loop; results: LoopResults | undefined; editable: boolean }) {
  const { edits, stage, unstage, newRowId } = useStagedEdits();
  const added = edits.flatMap((edit) => (edit.kind === "option.add" ? [edit.row] : []));
  const removed = new Set(edits.flatMap((edit) => (edit.kind === "option.remove" ? [edit.key] : [])));
  const keys = stagedKeys(loop, edits);
  const errors = useMemo(() => editsBody(loop, edits).errors ?? {}, [loop, edits]);
  const shares = new Map(results?.share?.options.map((option) => [option.key, option.share]) ?? []);
  const fallback = edits.find((edit) => edit.kind === "fallback");
  const fallbackOption = fallback?.kind === "fallback" ? fallback.option : loop.fallback;
  const launched = loop.state !== "draft";

  const chooseFallback = (option: string) => {
    if (option === loop.fallback) unstage("fallback");
    else stage({ kind: "fallback", option });
  };
  const editRow = (row: OptionRow, patch: Partial<OptionRow>) => stage({ kind: "option.add", row: { ...row, ...patch } });
  const removeRow = (row: OptionRow) => {
    unstage(editId({ kind: "option.add", row }), ...(fallbackOption === row.id ? ["fallback"] : []));
  };

  return (
    <Section title="Options" note={launched ? "options are fixed within a cycle" : "the config is what your app receives"}>
      <div role="radiogroup" aria-label="Fallback option" className="rounded-n-panel border border-n-line">
        <div className={`${GRID} rounded-t-n-panel border-b border-n-line-2 bg-n-bg px-3 py-2 n-label font-normal text-n-text-3`}>
          <span>Option</span>
          <span>Key</span>
          <span>Config</span>
          <span>{launched ? "Share now" : ""}</span>
        </div>
        {loop.options.map((option) => {
          const dropped = removed.has(option.key);
          return (
            <div key={option.id} className={cn(GRID, "border-b border-n-line-2 px-3 py-2.5", dropped && "bg-n-fill-1")}>
              <div className="flex min-w-0 items-center gap-1.5">
                <FallbackRadio
                  label={option.name}
                  value={option.key}
                  checked={fallbackOption === option.key}
                  editable={editable}
                  onChoose={chooseFallback}
                />
                <span className={cn("n-body truncate", dropped ? "text-n-text-3 line-through" : "text-n-text-1")}>{option.name}</span>
                {editable && (
                  <IconButton
                    aria-label={`${dropped ? "Keep" : "Remove"} ${option.name}`}
                    title={dropped ? "Keep it" : "Remove it"}
                    onClick={() =>
                      dropped
                        ? unstage(editId({ kind: "option.remove", key: option.key, name: option.name }))
                        : stage({ kind: "option.remove", key: option.key, name: option.name })
                    }
                    className="-my-1.5 ml-auto size-6 shrink-0 text-n-text-3"
                  >
                    {dropped ? <Undo2 size={12} /> : <X size={12} />}
                  </IconButton>
                )}
              </div>
              <span className={cn("n-mono truncate", dropped ? "text-n-text-3" : "text-n-text-2")}>{option.key}</span>
              <span className={cn("n-mono truncate", dropped ? "text-n-text-3" : "text-n-text-2")}>{JSON.stringify(option.config)}</span>
              <span className="n-meta tabular-nums text-n-text-1">
                {dropped ? <StagedTag /> : launched ? shareNow(shares.get(option.key)) : ""}
              </span>
            </div>
          );
        })}
        {added.map((row, at) => (
          <AddedRow
            key={row.id}
            row={row}
            at={loop.options.length + at + 1}
            optionKey={keys.get(row.id) ?? ""}
            errors={errors[row.id]}
            fallback={fallbackOption === row.id}
            onFallback={chooseFallback}
            onChange={(patch) => editRow(row, patch)}
            onRemove={() => removeRow(row)}
          />
        ))}
        {editable && (
          <div className="flex items-center justify-between gap-2 px-1.5 py-1">
            <Button
              variant="quiet"
              size="sm"
              onClick={() => stage({ kind: "option.add", row: { id: newRowId(), name: "", key: null, config: "" } })}
              className="text-n-text-3"
            >
              <Plus size={13} />
              Add option
            </Button>
            <span className="n-meta px-2 text-n-text-3">or ask your agent: &ldquo;add an option to {loop.key}&rdquo;</span>
          </div>
        )}
      </div>
    </Section>
  );
}

function AddedRow({
  row,
  at,
  optionKey,
  errors,
  fallback,
  onFallback,
  onChange,
  onRemove,
}: {
  row: OptionRow;
  at: number;
  optionKey: string;
  errors: RowErrors | undefined;
  fallback: boolean;
  onFallback: (option: string) => void;
  onChange: (patch: Partial<OptionRow>) => void;
  onRemove: () => void;
}) {
  return (
    <div className={cn(GRID, "border-b border-n-line-2 bg-n-fill-1 px-3 py-1.5")}>
      <div className="flex min-w-0 items-start gap-1.5">
        <span className="mt-2.5">
          <FallbackRadio label={row.name.trim() || `option ${at}`} value={row.id} checked={fallback} editable onChoose={onFallback} />
        </span>
        <TextField
          hideLabel
          autoFocus={!row.name}
          label={`Option ${at} name`}
          placeholder="Option name"
          maxLength={255}
          value={row.name}
          error={errors?.name}
          className="min-w-0 flex-1"
          onChange={(event) => onChange({ name: event.target.value })}
        />
      </div>
      <MonoField
        hideLabel
        label={`Option ${at} key`}
        placeholder="key"
        value={optionKey}
        error={errors?.key}
        onChange={(event) => onChange({ key: event.target.value || null })}
      />
      <MonoField
        multiline
        hideLabel
        rows={1}
        label={`Option ${at} config`}
        placeholder={'{ "headline": "Free returns" }'}
        value={row.config}
        error={errors?.config}
        onChange={(event) => onChange({ config: event.target.value })}
      />
      <div className="mt-1.5 flex items-center justify-between gap-1">
        <StagedTag />
        <IconButton aria-label={`Remove option ${at}`} onClick={onRemove} className="size-6 shrink-0 text-n-text-3">
          <X size={12} />
        </IconButton>
      </div>
    </div>
  );
}

function FallbackRadio({
  label,
  value,
  checked,
  editable,
  onChoose,
}: {
  label: string;
  value: string;
  checked: boolean;
  editable: boolean;
  onChoose: (value: string) => void;
}) {
  const Icon = checked ? CircleDot : Circle;
  if (!editable) {
    return (
      <Icon
        size={12}
        aria-label={checked ? `${label} is the fallback` : undefined}
        className={cn("shrink-0", checked ? "text-n-text-1" : "text-n-text-3")}
      />
    );
  }
  return (
    <label title="Use as the fallback" className="relative flex shrink-0 cursor-pointer text-n-text-3 hover:text-n-text-1">
      <input
        type="radio"
        name="fallback"
        value={value}
        checked={checked}
        aria-label={`Use ${label} as the fallback`}
        onChange={() => onChoose(value)}
        className="peer sr-only"
      />
      <Icon
        size={12}
        className={cn(
          "rounded-full peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-n-ink",
          checked && "text-n-text-1",
        )}
      />
    </label>
  );
}

function MetricPart({
  loop,
  editable,
  staged,
}: {
  loop: Loop;
  editable: boolean;
  staged: Extract<StagedEdit, { kind: "metric" }> | undefined;
}) {
  const { stage, unstage } = useStagedEdits();
  const [creating, setCreating] = useState(false);
  const listed = useQuery({ queryKey: queryKeys.metrics.list, queryFn: metrics.list, enabled: editable });
  const value = staged?.metric.id ?? loop.metric.id;
  const picked = listed.data?.find((metric) => metric.id === value);
  const choose = (metric: { id: string; name: string }) => {
    if (metric.id === loop.metric.id) unstage("metric");
    else stage({ kind: "metric", metric: { id: metric.id, name: metric.name } });
  };

  return (
    <Section title="Metric">
      {editable ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Picker
              hideLabel
              label="Metric"
              className="w-[320px]"
              value={value}
              options={[
                ...(listed.data?.some((metric) => metric.id === loop.metric.id)
                  ? []
                  : [{ value: loop.metric.id, label: loop.metric.name }]),
                ...(listed.data ?? []).map((metric) => ({
                  value: metric.id,
                  label: metric.name,
                  hint: metric.id === loop.metric.id ? "now" : `${metricTypeLabel(metric.type)} · ${windowLabel(metric.window_seconds)}`,
                })),
              ]}
              error={listed.isError ? "Couldn't load your metrics." : undefined}
              onChange={(id) => {
                const metric = listed.data?.find((candidate) => candidate.id === id);
                choose(metric ?? { id, name: loop.metric.name });
              }}
              create={{ label: "Create a metric", onSelect: () => setCreating(true) }}
            />
            {staged && (
              <>
                <span className="n-meta text-n-new-fg">was {loop.metric.name}</span>
                <StagedTag />
              </>
            )}
          </div>
          {loop.state !== "draft" && <p className="n-meta text-n-text-3">{CYCLE_CAPTION}</p>}
          <CreateMetricDialog open={creating} onClose={() => setCreating(false)} onCreated={choose} />
        </>
      ) : null}
      {picked && staged ? (
        <MetricFacts type={metricTypeLabel(picked.type)} window={windowLabel(picked.window_seconds)} version={picked.version} usedBy={usedBy(picked)} />
      ) : (
        <>
          {!editable && <p className="n-mono text-n-text-1">{loop.metric.name}</p>}
          <p className="n-body text-n-text-2">{loop.metric.semantic}</p>
          <MetricFacts
            type={metricTypeLabel(loop.metric.type as MetricType)}
            window={windowLabel(loop.metric.window_seconds)}
            version={loop.metric.version}
            usedBy={picked ? usedBy(picked) : undefined}
          />
        </>
      )}
    </Section>
  );
}

function MetricFacts({ type, window, version, usedBy }: { type: string; window: string; version: string; usedBy?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
      <Fact label="Type" value={type} />
      <Fact label="Window" value={window} />
      <Fact label="Version" value={version} />
      {usedBy && <Fact label="Used by" value={usedBy} />}
    </div>
  );
}

function Owner({
  loop,
  editable,
  staged,
}: {
  loop: Loop;
  editable: boolean;
  staged: Extract<StagedEdit, { kind: "owner" }> | undefined;
}) {
  const { stage, unstage } = useStagedEdits();
  const members = useQuery({
    queryKey: queryKeys.workspace.members(),
    queryFn: () => auth.listMembers(),
    enabled: editable,
  });
  const people = (members.data?.users ?? []).filter((user) => user.is_active);
  const value = staged?.owner.id ?? loop.owner.id;

  return (
    <section className="flex flex-wrap items-center gap-6">
      <h2 className="n-body font-semibold text-n-text-1">Owner</h2>
      {editable ? (
        <Picker
          hideLabel
          label="Owner"
          className="w-[240px]"
          value={value}
          options={[
            ...(people.some((person) => person.id === loop.owner.id) ? [] : [{ value: loop.owner.id, label: loop.owner.name }]),
            ...people.map((person) => ({ value: person.id, label: person.name || person.email })),
          ]}
          error={members.isError ? "Couldn't load your workspace's members." : undefined}
          onChange={(id) => {
            if (id === loop.owner.id) return unstage("owner");
            const person = people.find((candidate) => candidate.id === id);
            if (person) stage({ kind: "owner", owner: { id, name: person.name || person.email } });
          }}
        />
      ) : (
        <ActorRef actor={{ kind: "member", name: loop.owner.name }} className="n-body" />
      )}
      {staged && (
        <span className="flex items-center gap-2">
          <span className="n-meta text-n-new-fg">was {loop.owner.name}</span>
          <StagedTag />
        </span>
      )}
    </section>
  );
}

function shareNow(share: number | null | undefined): string {
  return share === null || share === undefined ? "—" : percent(share);
}

export function stagedOnBrief(edits: StagedEdit[]): boolean {
  return activeEdits(edits).some((edit) => editTab(edit) === "brief");
}
