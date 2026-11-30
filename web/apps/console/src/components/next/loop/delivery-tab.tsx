"use client";

import { useMemo, useState } from "react";
import { ConditionEditor, ConditionList } from "@/components/next/delivery/condition-editor";
import { DeliveryRule, RuleLine } from "@/components/next/delivery/rule";
import { ScheduleEditor, ScheduleLine } from "@/components/next/delivery/schedule-editor";
import { Token, TokenInput, TokenSelect } from "@/components/next/delivery/token";
import type { Loop } from "@/lib/api/types";
import {
  audienceLine,
  conditionsOf,
  rolloutLine,
  rowsOf,
  sameAudience,
  sameSchedule,
  scheduleLine,
  type ConditionRow,
  type Schedule,
} from "@/lib/loop/delivery";
import { editsBody, refusalPart, refusalText, stagedKeys, type StagedEdit } from "@/lib/loop/edits";
import { isFilled } from "@/lib/loop/new-loop";
import { useStagedEdits, type EditsCheck } from "./staged-edits";
import { TitleLine } from "./title-line";

const FALLBACK_NOTE = "Also what everyone gets while the loop is a draft, paused or retired.";

function find<K extends StagedEdit["kind"]>(edits: StagedEdit[], kind: K) {
  return edits.find((edit): edit is Extract<StagedEdit, { kind: K }> => edit.kind === kind);
}

export function DeliveryTab({ loop, check, canEdit }: { loop: Loop; check: EditsCheck; canEdit: boolean }) {
  const editable = canEdit && loop.state !== "retired";
  const { edits } = useStagedEdits();
  const refusal = check.refusal && refusalPart(check.refusal) === "delivery" ? check.refusal : undefined;

  return (
    <div className="flex flex-col gap-6">
      <TitleLine loop={loop} />
      {refusal && (
        <p role="alert" className="n-meta rounded-n-panel bg-n-part-bg px-4 py-3 text-n-text-1">
          <span className="font-medium text-n-part-fg">Refused: </span>
          {refusalText(refusal)}
        </p>
      )}
      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="n-body font-semibold text-n-text-1">Who it decides for</h2>
          <span className="n-meta text-n-text-3">read top to bottom</span>
        </div>
        <ol className="flex flex-col">
          <ScheduleRule loop={loop} editable={editable} staged={find(edits, "schedule")} />
          <AudienceRule loop={loop} editable={editable} staged={find(edits, "audience")} />
          <RolloutRule loop={loop} editable={editable} staged={find(edits, "rollout")} />
          <FallbackRule loop={loop} editable={editable} />
        </ol>
      </section>
    </div>
  );
}

function ScheduleRule({
  loop,
  editable,
  staged,
}: {
  loop: Loop;
  editable: boolean;
  staged: Extract<StagedEdit, { kind: "schedule" }> | undefined;
}) {
  const { stage, unstage } = useStagedEdits();
  const applied = loop.delivery.schedule;
  const schedule = staged?.schedule ?? applied;
  const change = (next: Schedule) => {
    if (sameSchedule(next, applied)) unstage("schedule");
    else stage({ kind: "schedule", schedule: next });
  };
  const note = staged
    ? [`Was: ${scheduleLine(applied)}.`, schedule.hours && `It stops at ${schedule.hours.end}.`].filter(Boolean).join(" ")
    : editable
      ? "Set active hours or a start date to decide only then. There is no end date."
      : undefined;

  return (
    <DeliveryRule number={1} label="Schedule" staged={Boolean(staged)} note={note}>
      {editable ? (
        <ScheduleEditor schedule={schedule} staged={Boolean(staged)} onChange={change} />
      ) : (
        <ScheduleLine schedule={schedule} staged={Boolean(staged)} />
      )}
    </DeliveryRule>
  );
}

function AudienceRule({
  loop,
  editable,
  staged,
}: {
  loop: Loop;
  editable: boolean;
  staged: Extract<StagedEdit, { kind: "audience" }> | undefined;
}) {
  const { edits, stage, unstage, newRowId } = useStagedEdits();
  const applied = loop.delivery.audience;
  const appliedRows = useMemo(() => rowsOf(applied, (at) => `applied-${at}`), [applied]);
  const rows = staged?.conditions ?? appliedRows;
  const errors = useMemo(() => editsBody(loop, edits).errors ?? {}, [loop, edits]);
  const change = (next: ConditionRow[]) => {
    const built = conditionsOf(next, loop.context);
    if (built.audience && sameAudience(built.audience, applied)) unstage("audience");
    else stage({ kind: "audience", conditions: next });
  };
  const note = staged
    ? `Was: ${audienceLine(applied)}. Every condition must hold.`
    : editable
      ? "Add conditions on context properties to decide for some visitors only. Every condition must hold."
      : undefined;

  return (
    <DeliveryRule number={2} label="Audience" staged={Boolean(staged)} note={note}>
      {editable ? (
        <ConditionEditor
          rows={rows}
          context={loop.context}
          errors={errors}
          staged={Boolean(staged)}
          newRowId={newRowId}
          onChange={change}
        />
      ) : (
        <ConditionList rows={rows} staged={Boolean(staged)} />
      )}
    </DeliveryRule>
  );
}

const PERCENT = /^\d{1,3}$/;

function RolloutRule({
  loop,
  editable,
  staged,
}: {
  loop: Loop;
  editable: boolean;
  staged: Extract<StagedEdit, { kind: "rollout" }> | undefined;
}) {
  const { stage, unstage } = useStagedEdits();
  const [typing, setTyping] = useState<string | null>(null);
  const applied = loop.delivery.rollout;
  const rollout = staged?.rollout ?? applied;
  const tone = staged ? "staged" : "plain";
  const invalid = typing !== null && !(PERCENT.test(typing) && Number(typing) <= 100);

  const change = (text: string) => {
    setTyping(text);
    if (!PERCENT.test(text) || Number(text) > 100) return;
    if (Number(text) === applied) unstage("rollout");
    else stage({ kind: "rollout", rollout: Number(text) });
  };
  const note = staged
    ? `Was: ${rolloutLine(applied)}.`
    : editable
      ? "Lower it to hold some of the audience on the fallback while you watch."
      : undefined;

  return (
    <DeliveryRule number={3} label="Rollout" staged={Boolean(staged)} note={note}>
      <RuleLine>
        <span>The loop decides for</span>
        {editable ? (
          <span className="inline-flex items-center">
            <TokenInput
              label="Rollout, percent"
              inputMode="numeric"
              tone={tone}
              invalid={invalid}
              value={typing ?? String(rollout)}
              className="rounded-r-none pr-0.5 text-right"
              onChange={(event) => change(event.target.value.trim())}
              onBlur={() => setTyping(null)}
            />
            <Token tone={tone} className="rounded-l-none pl-0">
              %
            </Token>
          </span>
        ) : (
          <Token tone={tone}>{rolloutLine(rollout)}</Token>
        )}
        <span>of that audience</span>
      </RuleLine>
      {invalid && (
        <p role="alert" className="n-meta text-n-no-fg">
          Use a whole number from 0 to 100.
        </p>
      )}
    </DeliveryRule>
  );
}

function FallbackRule({ loop, editable }: { loop: Loop; editable: boolean }) {
  const { edits, stage, unstage } = useStagedEdits();
  const staged = find(edits, "fallback");
  const option = staged?.option ?? loop.fallback;
  const removed = new Set(edits.flatMap((edit) => (edit.kind === "option.remove" ? [edit.key] : [])));
  const added = edits.flatMap((edit) => (edit.kind === "option.add" && isFilled(edit.row) ? [edit.row] : []));
  const keys = stagedKeys(loop, edits);
  const choices = [
    ...loop.options.filter((candidate) => !removed.has(candidate.key) || candidate.key === option),
    ...added.map((row) => ({ key: row.id, name: row.name.trim() || keys.get(row.id) || "New option" })),
  ].map((candidate) => ({ value: candidate.key, label: candidate.name }));
  const name = (key: string) => choices.find((choice) => choice.value === key)?.label ?? key;
  const tone = staged ? "staged" : "outline";

  return (
    <DeliveryRule
      number={4}
      label="Everyone else gets"
      last
      staged={Boolean(staged)}
      note={staged ? `Was: ${name(loop.fallback)}. ${FALLBACK_NOTE}` : FALLBACK_NOTE}
    >
      <RuleLine>
        {editable ? (
          <TokenSelect
            label="The fallback"
            value={option}
            choices={choices}
            tone={tone}
            onChange={(next) => (next === loop.fallback ? unstage("fallback") : stage({ kind: "fallback", option: next }))}
          />
        ) : (
          <Token tone={tone}>{name(option)}</Token>
        )}
        <span>the fallback</span>
      </RuleLine>
    </DeliveryRule>
  );
}
