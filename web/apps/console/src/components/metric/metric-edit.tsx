"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil } from "lucide-react";
import { useToast } from "@qbrix/ui/components/toast";
import { Button, IconButton } from "@qbrix/ui/components/button";
import { LoopRef } from "@qbrix/ui/components/entity";
import { TextArea, TextField } from "@qbrix/ui/components/field";
import { Segmented } from "@qbrix/ui/components/segmented";
import { Consequence } from "@qbrix/ui/components/staged";
import { routes } from "@/config/routes";
import { metrics } from "@/lib/api/metrics";
import { queryKeys } from "@/lib/api/query-keys";
import type { MetricDetail, MetricLoop, MetricUpdateBody, MetricUpdated, SemanticChange } from "@/lib/api/types";
import { windowLabel } from "@/lib/loop/fact";
import { LOOP_STATE } from "@/lib/loop/status";
import { parseWindow } from "@/lib/metric/new-metric";
import {
  nextVersion,
  SEMANTIC_CHOICES,
  semanticConsequence,
  windowConsequence,
  windowSentence,
  windowWas,
  type ChangeConsequence,
} from "@/lib/metric/page";
import { Part } from "./part";
import { SemanticText } from "./semantic-text";

function applied(result: MetricUpdated, body: MetricUpdateBody): string {
  if (body.semantic_change === "reword") return "Saved the description";
  const started = result.cycles.length;
  if (started === 0) return `Version ${result.metric.version} serves every loop now`;
  return `Version ${result.metric.version} started a new cycle on ${started} ${started === 1 ? "loop" : "loops"}`;
}

function useMetricUpdate(metric: MetricDetail, onDone: () => void) {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (body: MetricUpdateBody) => metrics.update(metric.name, body),
    onSuccess: (result, body) => {
      toast.success(applied(result, body));
      onDone();
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.metrics.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.changes.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.loops.all });
    },
  });
}

function LoopLines({ lines }: { lines: ChangeConsequence["loops"] }) {
  if (lines.length === 0) return null;
  return (
    <ul className="mb-3 flex flex-col gap-2">
      {lines.map(({ loop, line }) => (
        <li key={loop.id} className="grid grid-cols-[200px_minmax(0,1fr)] gap-4">
          <span className="n-body flex min-w-0 items-center gap-2">
            <LoopRef name={loop.name} href={routes.loop(loop.key)} className="truncate" />
            <span className="n-meta shrink-0 text-n-text-3">{LOOP_STATE[loop.state].label.toLowerCase()}</span>
          </span>
          <span className="n-meta text-n-text-2">{line}</span>
        </li>
      ))}
    </ul>
  );
}

function Confirm({
  consequence,
  pending,
  onApply,
  onCancel,
}: {
  consequence: ChangeConsequence;
  pending: boolean;
  onApply: (reason: string | undefined) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <Consequence
      title={consequence.title}
      field={
        <>
          <LoopLines lines={consequence.loops} />
          <TextField
            label="Reason, optional"
            hideLabel
            placeholder="Reason, optional"
            value={reason}
            disabled={pending}
            onChange={(event) => setReason(event.target.value)}
          />
        </>
      }
      action={
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="secondary" size="sm" disabled={pending} onClick={onCancel}>
            Cancel
          </Button>
          <Button size="sm" disabled={pending} onClick={() => onApply(reason.trim() || undefined)}>
            <Check size={13} />
            {consequence.action}
          </Button>
        </div>
      }
    >
      {consequence.body}
    </Consequence>
  );
}

function Was({ children }: { children: React.ReactNode }) {
  return <p className="n-meta text-n-text-3">{children}</p>;
}

export function SemanticPart({ metric, loops, canEdit }: { metric: MetricDetail; loops: MetricLoop[]; canEdit: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [choice, setChoice] = useState<SemanticChange | null>(null);
  const close = () => {
    setDraft(null);
    setChoice(null);
  };
  const update = useMetricUpdate(metric, close);
  const changed = draft !== null && draft.trim() !== "" && draft.trim() !== metric.semantic.trim();
  const minor = nextVersion(metric.version, "minor");

  if (draft === null) {
    return (
      <Part title="Semantic" note="what agents and people read it as">
        <div className="flex items-start gap-3">
          <p className="n-body min-w-0 flex-1 whitespace-pre-wrap text-n-text-1">
            <SemanticText text={metric.semantic} />
          </p>
          {canEdit && (
            <IconButton aria-label="Edit the semantic" onClick={() => setDraft(metric.semantic)} className="-my-1 text-n-text-3">
              <Pencil size={13} />
            </IconButton>
          )}
        </div>
      </Part>
    );
  }

  return (
    <Part title="Semantic" note={`version ${metric.version}`}>
      <TextArea
        autoFocus
        hideLabel
        label="Semantic"
        rows={2}
        value={draft}
        disabled={update.isPending}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && close()}
      />
      <Was>was “{metric.semantic}”</Was>
      {changed ? (
        <>
          <div className="flex flex-col gap-2">
            <p className="n-meta font-medium text-n-text-3">What changed?</p>
            <Segmented
              boxed
              label="What changed?"
              value={choice}
              options={SEMANTIC_CHOICES.map(({ value, label }) => ({ value, label }))}
              onChange={setChoice}
              className="self-start"
            />
            {choice && <p className="n-meta text-n-text-2">{SEMANTIC_CHOICES.find((option) => option.value === choice)?.hint(minor)}</p>}
          </div>
          {choice && (
            <Confirm
              consequence={semanticConsequence(choice, metric, loops)}
              pending={update.isPending}
              onCancel={close}
              onApply={(reason) => update.mutate({ semantic: draft.trim(), semantic_change: choice, reason })}
            />
          )}
        </>
      ) : (
        <div>
          <Button variant="secondary" size="sm" onClick={close}>
            Cancel
          </Button>
        </div>
      )}
    </Part>
  );
}

export function WindowPart({ metric, canEdit }: { metric: MetricDetail; canEdit: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const close = () => setDraft(null);
  const update = useMetricUpdate(metric, close);
  const seconds = draft === null ? null : parseWindow(draft);
  const changed = seconds !== null && seconds !== metric.window_seconds;

  if (draft === null) {
    return (
      <Part title="Window" note="how long a decision waits">
        <div className="flex items-start gap-3">
          <p className="n-body min-w-0 flex-1 text-n-text-1">{windowSentence(metric.window_seconds)}</p>
          {canEdit && (
            <IconButton aria-label="Edit the window" onClick={() => setDraft(windowLabel(metric.window_seconds))} className="-my-1 text-n-text-3">
              <Pencil size={13} />
            </IconButton>
          )}
        </div>
      </Part>
    );
  }

  return (
    <Part title="Window" note="how long a decision waits">
      <TextField
        autoFocus
        hideLabel
        label="Window"
        placeholder="12 hours"
        className="max-w-[240px]"
        value={draft}
        disabled={update.isPending}
        error={draft.trim() !== "" && seconds === null ? "Use an amount and a unit, like 24 hours or 7 days." : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && close()}
      />
      <Was>{windowWas(metric)}</Was>
      {changed ? (
        <Confirm
          consequence={windowConsequence(metric, seconds)}
          pending={update.isPending}
          onCancel={close}
          onApply={(reason) => update.mutate({ window_seconds: seconds, reason })}
        />
      ) : (
        <div>
          <Button variant="secondary" size="sm" onClick={close}>
            Cancel
          </Button>
        </div>
      )}
    </Part>
  );
}
