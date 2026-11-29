"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, Check, Pause, RotateCcw } from "lucide-react";
import { useToast } from "@qbrix/ui/components/toast";
import { Button } from "@qbrix/ui/next/button";
import { TextArea } from "@qbrix/ui/next/field";
import { Picker, type PickerOption } from "@qbrix/ui/next/picker";
import { loops } from "@/lib/api/loops";
import { queryKeys } from "@/lib/api/query-keys";
import { ApiError, type Loop, type LoopResults, type LoopServing } from "@/lib/api/types";
import { useApiErrorToast } from "@/lib/api/use-api-error-toast";
import {
  commitConsequence,
  fallbackName,
  pauseConsequence,
  percent,
  reopenConsequence,
  retireConsequence,
} from "@/lib/loop/fact";
import { StagedPanel, type StagedAction } from "./staged-action";

export type StateAction = Extract<StagedAction, "commit" | "reopen" | "pause" | "retire">;

/** what each action answers when another person moved the loop first */
const LOST_RACE: Record<StateAction, string> = {
  commit: "LOOP_NOT_LIVE",
  reopen: "LOOP_NOT_COMMITTED",
  pause: "LOOP_NOT_PAUSABLE",
  retire: "LOOP_NOT_RETIRABLE",
};

const KEEP: Partial<Record<Loop["state"], string>> = {
  live: "Keep live",
  committed: "Keep committed",
  paused: "Keep paused",
};

export function isStateAction(action: StagedAction | null): action is StateAction {
  return action === "commit" || action === "reopen" || action === "pause" || action === "retire";
}

export function StateConsequence({
  action,
  loop,
  results,
  onCancel,
  onDone,
}: {
  action: StateAction;
  loop: Loop;
  results: LoopResults | undefined;
  onCancel: () => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const showError = useApiErrorToast();
  const [reason, setReason] = useState("");
  const [option, setOption] = useState(() => leading(loop, results));

  const change = useMutation({
    mutationFn: async (): Promise<Loop | LoopServing> => {
      const why = reason.trim() || undefined;
      switch (action) {
        case "commit":
          return loops.commit(loop.key, option, why);
        case "reopen":
          return loops.reopen(loop.key, why);
        case "retire":
          return loops.retire(loop.key, why);
        case "pause":
          return loops.pause(loop.key, why);
      }
    },
    onSuccess: (answer) => {
      const serving = "serving_within_seconds" in answer ? answer : null;
      queryClient.setQueryData(queryKeys.loops.detail(loop.key), serving ? serving.loop : answer);
      if (serving) toast.success(`Serving ${fallbackName(loop)} within ${serving.serving_within_seconds} s`);
      onDone();
    },
    // replaces the global toast, so anything but a lost race has to show it itself
    onError: (error) => {
      if (error instanceof ApiError && error.code === LOST_RACE[action]) onDone();
      else showError(error);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.loops.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.pins.all });
    },
  });

  const { title, body } = {
    commit: commitConsequence,
    reopen: reopenConsequence,
    pause: pauseConsequence,
    retire: retireConsequence,
  }[action](loop);
  const pending = change.isPending;

  return (
    <StagedPanel
      title={title}
      field={
        <div className="flex flex-col gap-3">
          {action === "commit" && (
            <Picker
              label="Commit to"
              value={option}
              options={choices(loop, results)}
              onChange={setOption}
            />
          )}
          <TextArea
            label="Reason, optional"
            rows={2}
            value={reason}
            disabled={pending}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      }
      action={
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="secondary" disabled={pending} onClick={onCancel}>
            {action === "commit" ? "Keep learning" : (KEEP[loop.state] ?? "Cancel")}
          </Button>
          <Confirm action={action} pending={pending} onClick={() => change.mutate()} />
        </div>
      }
    >
      {body}
    </StagedPanel>
  );
}

function Confirm({ action, pending, onClick }: { action: StateAction; pending: boolean; onClick: () => void }) {
  const { Icon, idle, busy } = {
    commit: { Icon: Check, idle: "Commit", busy: "Committing" },
    reopen: { Icon: RotateCcw, idle: "Reopen", busy: "Reopening" },
    pause: { Icon: Pause, idle: "Pause", busy: "Pausing" },
    retire: { Icon: Archive, idle: "Retire loop", busy: "Retiring" },
  }[action];
  return (
    <Button variant={action === "retire" ? "danger" : "primary"} disabled={pending} onClick={onClick}>
      <Icon size={13} />
      {pending ? busy : idle}
    </Button>
  );
}

function shareOf(results: LoopResults | undefined, key: string): number | null {
  return results?.share?.options.find((option) => option.key === key)?.share ?? null;
}

function choices(loop: Loop, results: LoopResults | undefined): PickerOption<string>[] {
  return loop.options.map(({ key, name }) => {
    const share = shareOf(results, key);
    return { value: key, label: name, hint: share === null ? undefined : `${percent(share)} now` };
  });
}

/** the option with the largest share now, so the usual commit is one click */
function leading(loop: Loop, results: LoopResults | undefined): string {
  const ranked = [...loop.options].sort((a, b) => (shareOf(results, b.key) ?? -1) - (shareOf(results, a.key) ?? -1));
  return ranked[0]?.key ?? "";
}
