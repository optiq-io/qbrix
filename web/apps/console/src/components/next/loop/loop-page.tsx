"use client";

import { useEffect, useState } from "react";
import { notFound } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Play, Rocket } from "lucide-react";
import { Button } from "@qbrix/ui/next/button";
import { Menu } from "@qbrix/ui/next/menu";
import { ObjectPage } from "@qbrix/ui/next/object-page";
import { CouldntLoad } from "@qbrix/ui/next/page-error";
import { usePin } from "@/components/next/shell/pinned";
import { routes } from "@/config/routes";
import { loops } from "@/lib/api/loops";
import { usePageReady } from "@/lib/api/page-ready";
import { queryKeys } from "@/lib/api/query-keys";
import {
  ApiError,
  type ChangeEntry,
  type Loop,
  type LoopCycleDetail,
  type LoopResults,
  type ResultsRange,
} from "@/lib/api/types";
import { useAuth } from "@/lib/auth/context";
import { prompts, statusRow } from "@/lib/header/status";
import { pauseOf } from "@/lib/loop/pause";
import { loopStatus } from "@/lib/loop/status";
import { CyclesTab, useCycles } from "./cycles-tab";
import { HistoryTab } from "./history-tab";
import { LoopLoading } from "./loading";
import { LoopOverview } from "./overview";
import { LoopRail } from "./rail";
import { useStagedAction } from "./staged-action";

const RESULTS_POLL_MS = 10_000;
const DETAIL_POLL_MS = 30_000;
const CLOCK_MS = 10_000;

function isMissing(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

function retryUnlessMissing(count: number, error: unknown): boolean {
  return !isMissing(error) && count < 1;
}

function useResults(key: string, range: ResultsRange, enabled: boolean, keepPrevious = false) {
  return useQuery({
    queryKey: queryKeys.loops.results(key, range),
    queryFn: () => loops.results(key, range),
    enabled,
    refetchInterval: RESULTS_POLL_MS,
    staleTime: RESULTS_POLL_MS / 2,
    placeholderData: keepPrevious ? keepPreviousData : undefined,
  });
}

export type LoopTab = "overview" | "cycles" | "history";

export function LoopPage({ loopKey, tab }: { loopKey: string; tab: LoopTab }) {
  const [range, setRange] = useState<ResultsRange>("cycle");

  const detail = useQuery({
    queryKey: queryKeys.loops.detail(loopKey),
    queryFn: () => loops.get(loopKey),
    refetchInterval: DETAIL_POLL_MS,
    staleTime: DETAIL_POLL_MS / 2,
    retry: retryUnlessMissing,
  });
  const launched = Boolean(detail.data?.cycle);

  const overview = tab === "overview";
  const cycle = useResults(loopKey, "cycle", detail.isSuccess);
  const day = useResults(loopKey, "24h", launched && overview);
  const chart = useResults(loopKey, range, launched && overview, true);
  const cycles = useCycles(loopKey, launched && tab === "cycles");
  const changes = useQuery({
    queryKey: queryKeys.loops.changes(loopKey),
    queryFn: () => loops.changes(loopKey),
    enabled: detail.isSuccess,
    refetchInterval: DETAIL_POLL_MS,
    staleTime: DETAIL_POLL_MS / 2,
  });

  const milestones = useQuery({
    queryKey: queryKeys.loops.milestones(loopKey),
    queryFn: () => loops.milestones(loopKey),
    refetchInterval: DETAIL_POLL_MS,
  });

  const ready = usePageReady([
    detail,
    cycle,
    changes,
    milestones,
    cycles.cycles,
    cycles.changes,
    ...cycles.results,
  ]);
  // the first paint waits for every query; a cycle started later shows as it arrives
  const [revealed, setRevealed] = useState(false);
  if (ready && detail.data && !revealed) setRevealed(true);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);

  if (isMissing(detail.error)) notFound();

  const failed = [detail, cycle, changes, cycles.cycles, cycles.changes].find((query) => query.isError && !query.data);
  if (failed) {
    return (
      <CouldntLoad
        requestId={failed.error instanceof ApiError ? failed.error.requestId : undefined}
        onRetry={() => {
          detail.refetch();
          cycle.refetch();
          changes.refetch();
          cycles.cycles.refetch();
          cycles.changes.refetch();
        }}
        home={{ href: routes.next.home, label: "Go to loops" }}
      />
    );
  }

  if (!revealed || !detail.data) return <LoopLoading />;

  return (
    <LoopFrame
      tab={tab}
      cycles={cycles.cycles.data ?? []}
      cyclesResults={cycles.results.map((query) => query.data)}
      cycleChanges={cycles.changes.data ?? []}
      loop={detail.data}
      cycleResults={cycle.data}
      dayResults={day.data}
      chartResults={chart.data}
      range={range}
      onRangeChange={setRange}
      changes={changes.data ?? []}
      milestones={milestones.data ?? []}
      now={now}
    />
  );
}

function LoopFrame({
  tab,
  cycles,
  cyclesResults,
  cycleChanges,
  loop,
  cycleResults,
  dayResults,
  chartResults,
  range,
  onRangeChange,
  changes,
  milestones,
  now,
}: Omit<
  React.ComponentProps<typeof LoopOverview>,
  "row" | "status" | "pause" | "staging" | "onCancel" | "onDone"
> & {
  tab: LoopTab;
  cycles: LoopCycleDetail[];
  cyclesResults: (LoopResults | undefined)[];
  cycleChanges: ChangeEntry[];
  loop: Loop;
}) {
  const { user } = useAuth();
  const { staging, actionRef, open, cancel, finish } = useStagedAction(loop.state);
  const canEdit = user?.role !== "viewer";
  const pin = usePin({ kind: "loop", ref: loop.id, name: loop.name, key: loop.key, state: loop.state });
  const status = loopStatus(loop.state, cycleResults);
  const pause = pauseOf(loop, changes);
  const row = statusRow({ kind: "loop", status, alert: pause?.byQbrix });
  const paused = loop.state === "paused";
  const draft = loop.state === "draft";
  const menu = draft
    ? [pin.menuItem, { label: "Delete draft", tone: "danger" as const, canEdit, onSelect: () => open("delete") }]
    : [pin.menuItem];

  const tabs = [
    { key: "overview", label: "Overview", href: routes.next.loop(loop.key) },
    { key: "cycles", label: "Cycles", count: loop.cycle?.number, href: routes.next.loopCycles(loop.key) },
    { key: "history", label: "History", href: routes.next.loopHistory(loop.key) },
  ];

  return (
    <ObjectPage
      crumbs={[{ label: "Loops", href: routes.next.home }, { label: loop.name }]}
      menu={<Menu items={menu} />}
      tabs={tabs}
      activeTab={tab}
      actions={
        staging || tab !== "overview" ? undefined : draft ? (
          <Button ref={actionRef} size="sm" onClick={() => open("launch")}>
            <Rocket size={13} />
            Launch
          </Button>
        ) : paused ? (
          <Button ref={actionRef} size="sm" onClick={() => open("resume")}>
            <Play size={13} />
            Resume
          </Button>
        ) : undefined
      }
      canEdit={canEdit}
      viewOnly={`Ask ${loop.owner.name} to ${paused ? "resume" : "change"} this loop`}
      rail={
        <LoopRail loop={loop} pause={pause} results={cycleResults} prompts={prompts(row, loop.name)} now={now} />
      }
    >
      {tab === "cycles" && (
        <CyclesTab
          loop={loop}
          status={status}
          cycles={cycles}
          results={cyclesResults}
          changes={cycleChanges}
          now={now}
          canEdit={canEdit}
          staging={staging}
          actionRef={actionRef}
          onOpen={open}
          onCancel={cancel}
          onDone={finish}
        />
      )}
      {tab === "history" && <HistoryTab loop={loop} status={status} changes={changes} now={now} />}
      {tab === "overview" && (
        <LoopOverview
          loop={loop}
          row={row}
          status={status}
          pause={pause}
          cycleResults={cycleResults}
          dayResults={dayResults}
          chartResults={chartResults}
          range={range}
          onRangeChange={onRangeChange}
          changes={changes}
          milestones={milestones}
          now={now}
          staging={canEdit ? staging : null}
          onCancel={cancel}
          onDone={finish}
        />
      )}
    </ObjectPage>
  );
}
