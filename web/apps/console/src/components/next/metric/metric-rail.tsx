"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Trash2 } from "lucide-react";
import { useToast } from "@qbrix/ui/components/toast";
import { Button } from "@qbrix/ui/next/button";
import { AskYourAgent } from "@qbrix/ui/next/empty";
import { LoopRef } from "@qbrix/ui/next/entity";
import { TextField } from "@qbrix/ui/next/field";
import { Property, RailSection } from "@qbrix/ui/next/object-page";
import { StateDot } from "@qbrix/ui/next/state";
import { Consequence } from "@qbrix/ui/next/staged";
import { SendIt } from "@qbrix/ui/next/wire";
import { routes } from "@/config/routes";
import { metrics } from "@/lib/api/metrics";
import { queryKeys } from "@/lib/api/query-keys";
import { ApiError, type MetricDetail, type MetricLoop } from "@/lib/api/types";
import { useApiErrorToast } from "@/lib/api/use-api-error-toast";
import { LOOP_STATE } from "@/lib/loop/status";
import { metricTypeLabel } from "@/lib/metric/new-metric";
import { arrivesLine, DELETE_CONSEQUENCE, deleteLine, deleteState, nameLocked, type DeleteState } from "@/lib/metric/page";

function UsedBy({ loops }: { loops: MetricLoop[] }) {
  return (
    <RailSection title="Used by">
      {loops.length === 0 ? (
        <p className="n-body text-n-text-3">No loop yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {loops.map((loop) => {
            const { label, state } = LOOP_STATE[loop.state];
            return (
              <li key={loop.id} className="n-body flex min-w-0 items-center gap-2">
                {state ? <StateDot state={state} /> : <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-n-line" />}
                <LoopRef name={loop.name} href={routes.next.loop(loop.key)} className="truncate" />
                <span className="n-meta ml-auto shrink-0 text-n-text-3">{label.toLowerCase()}</span>
              </li>
            );
          })}
        </ul>
      )}
    </RailSection>
  );
}

function Delete({ metric, loops }: { metric: MetricDetail; loops: MetricLoop[] }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const showError = useApiErrorToast();
  const [pressed, setPressed] = useState(false);
  const [reason, setReason] = useState("");
  const [refused, setRefused] = useState(false);
  const state: DeleteState = refused ? { kind: "stays", loop: null } : deleteState(loops);

  const remove = useMutation({
    mutationFn: () => metrics.remove(metric.name, reason.trim() || undefined),
    onSuccess: () => {
      toast.success(`Deleted ${metric.name}`);
      queryClient.removeQueries({ queryKey: queryKeys.metrics.detail(metric.name) });
      router.push(routes.next.metrics);
    },
    // replaces the global toast: a loop that ran with it in an earlier cycle is only known once refused
    onError: (error) => {
      if (error instanceof ApiError && error.code === "METRIC_IN_USE") setRefused(true);
      else showError(error);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.metrics.list });
      queryClient.invalidateQueries({ queryKey: queryKeys.changes.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.pins.all });
    },
  });

  if (pressed && state.kind === "deletable") {
    return (
      <RailSection title="Delete">
        <Consequence
          stacked
          title={`Deleting ${metric.name} can't be undone.`}
          field={
            <TextField
              label="Reason, optional"
              hideLabel
              placeholder="Reason, optional"
              value={reason}
              disabled={remove.isPending}
              onChange={(event) => setReason(event.target.value)}
            />
          }
          action={
            <div className="flex items-center gap-2">
              <Button variant="danger" size="sm" disabled={remove.isPending} onClick={() => remove.mutate()}>
                <Trash2 size={13} />
                Delete {metric.name}
              </Button>
              <Button variant="secondary" size="sm" disabled={remove.isPending} onClick={() => setPressed(false)}>
                Cancel
              </Button>
            </div>
          }
        >
          {DELETE_CONSEQUENCE}
        </Consequence>
      </RailSection>
    );
  }

  return (
    <RailSection title="Delete">
      <p className="n-meta text-n-text-2">{deleteLine(state, metric.name)}</p>
      {state.kind === "deletable" && (
        <div>
          <Button variant="quiet" size="sm" className="text-n-no-fg" onClick={() => setPressed(true)}>
            Delete metric
          </Button>
        </div>
      )}
      {state.kind === "draft" && (
        <Link href={routes.next.loopBrief(state.loop.key)} className="n-meta inline-flex items-center gap-1 text-n-text-1 hover:underline">
          Open {state.loop.name}
          <ArrowRight size={12} />
        </Link>
      )}
    </RailSection>
  );
}

export function MetricRail({
  metric,
  loops,
  prompts,
  canEdit,
}: {
  metric: MetricDetail;
  loops: MetricLoop[];
  prompts: string[];
  canEdit: boolean;
}) {
  return (
    <>
      <RailSection title="Metric">
        <Property label="Type" value={metricTypeLabel(metric.type)} />
        <Property label="Version" value={metric.version} />
        <Property label="Name" value={nameLocked(loops) ? "locked · a loop launched with it" : "can change until a loop launches"} />
        <Property label="Arrives" value={arrivesLine(metric)} />
      </RailSection>
      <UsedBy loops={loops} />
      <SendIt eventName={metric.name} />
      {canEdit && <Delete metric={metric} loops={loops} />}
      <AskYourAgent label="Ask your agent · about this metric" prompts={prompts} className="mt-auto" />
    </>
  );
}
