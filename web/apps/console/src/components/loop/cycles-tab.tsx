"use client";

import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Info, RefreshCw, RotateCcw } from "lucide-react";
import { Button } from "@qbrix/ui/components/button";
import { RailLine, TimeRail, type RailEntry } from "@qbrix/ui/components/time-rail";
import { LOOP_CHANGES, loops } from "@/lib/api/loops";
import { queryKeys } from "@/lib/api/query-keys";
import type { ChangeEntry, Loop, LoopCycleDetail, LoopResults } from "@/lib/api/types";
import type { LoopStatus } from "@/lib/header/status";
import type { StagedAction } from "@/lib/loop/action";
import { cycleActions, cycleStories } from "@/lib/loop/cycle";
import { toRailEntry } from "@/lib/loop/event";
import { nowLine } from "@/lib/loop/fact";
import { CycleCard, cycleRailKey } from "./cycle-card";
import { ResetCycle } from "./reset-cycle";
import { StartCycle } from "./start-cycle";
import { TitleLine } from "./title-line";

const RESULTS_POLL_MS = 10_000;
const CHANGES_POLL_MS = 30_000;

/** the cycles and each one's own results: an ended cycle's never change, so they're read once */
export function useCycles(loopKey: string, enabled: boolean) {
  const cycles = useQuery({
    queryKey: queryKeys.loops.cycles(loopKey),
    queryFn: () => loops.cycles(loopKey),
    enabled,
  });
  const results = useQueries({
    queries: (cycles.data ?? []).map((cycle) => ({
      queryKey: queryKeys.loops.results(loopKey, "cycle", cycle.number),
      queryFn: () => loops.results(loopKey, "cycle", cycle.number),
      refetchInterval: cycle.ended_at ? false : RESULTS_POLL_MS,
      staleTime: cycle.ended_at ? Infinity : RESULTS_POLL_MS / 2,
    })),
  });
  const changes = useQuery({
    queryKey: queryKeys.loops.unfoldedChanges(loopKey),
    queryFn: () => loops.unfoldedChanges(loopKey),
    enabled,
    refetchInterval: CHANGES_POLL_MS,
  });
  return { cycles, results, changes };
}

export function CyclesTab({
  loop,
  status,
  cycles,
  results,
  changes,
  now,
  canEdit,
  staging,
  actionRef,
  onOpen,
  onCancel,
  onDone,
}: {
  loop: Loop;
  status: LoopStatus;
  cycles: LoopCycleDetail[];
  results: (LoopResults | undefined)[];
  /** unfolded, newest first */
  changes: ChangeEntry[];
  now: number;
  canEdit: boolean;
  staging: StagedAction | null;
  actionRef: (button: HTMLButtonElement | null) => void;
  onOpen: (action: StagedAction) => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  const actions = cycleActions(loop);
  const current = cycles.find((cycle) => !cycle.ended_at);
  const stories = useMemo(() => cycleStories(cycles, changes, changes.length < LOOP_CHANGES), [cycles, changes]);

  const entries = useMemo(() => {
    const rail: RailEntry[] = current ? [{ key: "now", kind: "now", at: "Now", state: "live" }] : [];
    for (const cycle of cycles) {
      const started = cycle.started_at ? Date.parse(cycle.started_at) : now;
      const state = cycle.ended_at ? "sealed" : "live";
      rail.push({ key: cycleRailKey(cycle), kind: "cycle", at: `Cycle ${cycle.number}`, cycle: cycle.number, state });
      for (const entry of stories.get(cycle.id) ?? []) {
        rail.push({ ...toRailEntry(entry, cycle.ended_at ? Infinity : started, now), cycle: cycle.number });
      }
    }
    return rail;
  }, [cycles, stories, current, now]);

  const opened = canEdit && actions.open ? staging : null;

  return (
    <div className="flex flex-col gap-6">
      <TitleLine loop={loop}>
        {canEdit && !opened && actions.open && (
          <>
            <Button ref={actionRef} variant="secondary" size="sm" onClick={() => onOpen("start")}>
              <RefreshCw size={13} />
              Start a new cycle
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onOpen("reset")}>
              <RotateCcw size={13} />
              Reset cycle
            </Button>
          </>
        )}
        {canEdit && !actions.open && actions.reason && <span className="n-meta text-n-text-3">{actions.reason}</span>}
      </TitleLine>

      {opened === "start" && (
        <StartCycle loop={loop} results={current ? results[cycles.indexOf(current)] : undefined} onCancel={onCancel} onDone={onDone} />
      )}
      {opened === "reset" && <ResetCycle loop={loop} onCancel={onCancel} onDone={onDone} />}

      {cycles.length > 0 && (
        <TimeRail entries={entries}>
          <div className="flex flex-col gap-4">
            {current && loop.cycle && (
              <RailLine entry="now" className="n-meta pl-3 text-n-text-3">
                {nowLine(status, loop.cycle, now)}
              </RailLine>
            )}
            {cycles.map((cycle, at) => (
              <CycleCard
                key={cycle.id}
                loop={loop}
                cycle={cycle}
                results={results[at]}
                current={current}
                next={cycle.ended_at ? cycles[at - 1]?.number : undefined}
                story={stories.get(cycle.id)}
                now={now}
              />
            ))}
          </div>
        </TimeRail>
      )}

      {cycles.length === 0 ? (
        <p className="n-meta text-n-text-3">Launching starts cycle 1. Each cycle shows here with its own shares and lift.</p>
      ) : (
        <p className="n-meta flex items-center gap-2 text-n-text-3">
          <Info size={12} className="shrink-0" />
          Each decision belongs to the cycle it was made in, so shares and lift are never pooled across cycles. Read them
          side by side.
        </p>
      )}
    </div>
  );
}
