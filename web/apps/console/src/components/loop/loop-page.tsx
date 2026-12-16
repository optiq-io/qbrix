"use client";

import { useEffect, useMemo, useState } from "react";
import { notFound, useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Check, Pause, Play, Rocket, RotateCcw } from "lucide-react";
import { Button } from "@qbrix/ui/components/button";
import { Menu } from "@qbrix/ui/components/menu";
import { ObjectPage } from "@qbrix/ui/components/object-page";
import { OrbWord } from "@qbrix/ui/components/orb";
import { usePhone } from "@qbrix/ui/components/phone";
import { CouldntLoad } from "@qbrix/ui/components/page-error";
import { ChangePanel } from "@/components/change/change-panel";
import { PANEL_RAIL, PANEL_RAIL_BODY } from "@/components/change/loading";
import { focusRow } from "@/components/change/use-keyboard";
import { usePin } from "@/components/shell/pinned";
import { routes } from "@/config/routes";
import { isOpen } from "@/lib/alert/alert";
import { alerts as alertsApi } from "@/lib/api/alerts";
import { loops } from "@/lib/api/loops";
import { usePageReady } from "@/lib/api/page-ready";
import { queryKeys } from "@/lib/api/query-keys";
import {
  ApiError,
  type Alert,
  type ChangeEntry,
  type HistoryCounts,
  type HistoryEntry,
  type Loop,
  type LoopCycleDetail,
  type LoopResults,
  type ResultsRange,
} from "@/lib/api/types";
import { useAuth } from "@/lib/auth/context";
import { statusRow } from "@/lib/header/status";
import { askedStep, DO_PARAM, stepHref, stepTab, type LoopTab, type StagedAction } from "@/lib/loop/action";
import { addressedEntry, parseHistoryFilters, type HistoryFilters, type HistoryOpen } from "@/lib/loop/history";
import { pauseOf } from "@/lib/loop/pause";
import { activeEdits, stagedOn } from "@/lib/loop/edits";
import { loopStatus } from "@/lib/loop/status";
import { BriefTab } from "./brief-tab";
import { CyclesTab, useCycles } from "./cycles-tab";
import { DeliveryTab } from "./delivery-tab";
import { useHistorySelection } from "./history-selection";
import { HistoryTab, useHistory } from "./history-tab";
import { LoopLoading } from "./loading";
import { MentionPanel } from "./mention-panel";
import { LoopOverview } from "./overview";
import { PhoneLoop } from "./phone-loop";
import { Preview } from "./preview";
import { LoopRail } from "./rail";
import { useStagedAction } from "./staged-action";
import { LoopStagedBar } from "./staged-bar";
import { useEditsCheck, useStagedEdits } from "./staged-edits";

const RESULTS_POLL_MS = 10_000;
const DETAIL_POLL_MS = 30_000;
const CLOCK_MS = 10_000;
const ALERTS_SHOWN = 20;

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

export function LoopPage({ loopKey, tab }: { loopKey: string; tab: LoopTab }) {
  const [range, setRange] = useState<ResultsRange>("cycle");
  const params = useSearchParams();
  const filters = useMemo(() => parseHistoryFilters(params), [params]);
  const addressed = useMemo(() => (tab === "history" ? addressedEntry(params) : null), [tab, params]);
  const asked = params.get(DO_PARAM);
  const phone = usePhone();

  const detail = useQuery({
    queryKey: queryKeys.loops.detail(loopKey),
    queryFn: () => loops.get(loopKey),
    refetchInterval: DETAIL_POLL_MS,
    staleTime: DETAIL_POLL_MS / 2,
    retry: retryUnlessMissing,
  });
  const launched = Boolean(detail.data?.cycle);

  const overview = tab === "overview" && !phone;
  const cycle = useResults(loopKey, "cycle", detail.isSuccess);
  const day = useResults(loopKey, "24h", launched && overview);
  const chart = useResults(loopKey, range, launched && overview, true);
  const retired = detail.data?.state === "retired";
  const cycles = useCycles(loopKey, launched && !phone && (tab === "cycles" || (overview && retired)));
  const historyTab = tab === "history" && !phone;
  const history = useHistory(loopKey, filters, detail.isSuccess && historyTab);
  const cycleList = useQuery({
    queryKey: queryKeys.loops.cycles(loopKey),
    queryFn: () => loops.cycles(loopKey),
    enabled: launched && historyTab,
  });
  const tabCounts = useQuery({
    queryKey: queryKeys.loops.historyCounts(loopKey, null),
    queryFn: () => loops.historyCounts(loopKey, null),
    enabled: detail.isSuccess,
    refetchInterval: DETAIL_POLL_MS,
  });
  const filterCounts = useQuery({
    queryKey: queryKeys.loops.historyCounts(loopKey, filters.who),
    queryFn: () => loops.historyCounts(loopKey, filters.who),
    enabled: detail.isSuccess && historyTab,
    refetchInterval: DETAIL_POLL_MS,
  });
  const changes = useQuery({
    queryKey: queryKeys.loops.changes(loopKey),
    queryFn: () => loops.changes(loopKey),
    enabled: detail.isSuccess,
    refetchInterval: DETAIL_POLL_MS,
    staleTime: DETAIL_POLL_MS / 2,
  });

  const mentions = useQuery({
    queryKey: queryKeys.loops.mentions(loopKey),
    queryFn: () => loops.mentions(loopKey),
    enabled: detail.isSuccess && overview,
    refetchInterval: DETAIL_POLL_MS,
  });

  const milestones = useQuery({
    queryKey: queryKeys.loops.milestones(loopKey),
    queryFn: () => loops.milestones(loopKey),
    refetchInterval: DETAIL_POLL_MS,
  });

  const alertParams = { loop: loopKey, limit: ALERTS_SHOWN };
  const loopAlerts = useQuery({
    queryKey: queryKeys.alerts.list(alertParams),
    queryFn: () => alertsApi.list(alertParams),
    enabled: detail.isSuccess,
    refetchInterval: RESULTS_POLL_MS,
    staleTime: RESULTS_POLL_MS / 2,
  });

  const ready = usePageReady([
    detail,
    cycle,
    changes,
    milestones,
    loopAlerts,
    cycles.cycles,
    cycles.changes,
    ...cycles.results,
    history,
    cycleList,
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

  const failed = [detail, cycle, changes, cycles.cycles, cycles.changes, history, cycleList].find(
    (query) => query.isError && !query.data,
  );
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
          history.refetch();
          cycleList.refetch();
        }}
        home={{ href: routes.home, label: "Go to loops" }}
      />
    );
  }

  if (!revealed || !detail.data) return <LoopLoading />;

  if (phone) {
    return (
      <PhoneLoop
        loop={detail.data}
        results={cycle.data}
        changes={changes.data ?? []}
        milestones={milestones.data ?? []}
        alerts={loopAlerts.data ?? []}
        now={now}
      />
    );
  }

  return (
    <LoopFrame
      tab={tab}
      cycles={cycles.cycles.data ?? []}
      cyclesResults={cycles.results.map((query) => query.data)}
      cycleChanges={cycles.changes.data ?? []}
      history={{
        cycles: cycleList.data ?? [],
        entries: history.data?.pages.flatMap((page) => page.entries) ?? [],
        counts: filterCounts.data,
        total: tabCounts.data,
        filters,
        addressed,
        more: history.hasNextPage,
        loadingMore: history.isFetchingNextPage,
        onLoadMore: history.fetchNextPage,
      }}
      loop={detail.data}
      cycleResults={cycle.data}
      dayResults={day.data}
      chartResults={chart.data}
      range={range}
      onRangeChange={setRange}
      changes={changes.data ?? []}
      mentions={mentions.data ?? []}
      milestones={milestones.data ?? []}
      alerts={loopAlerts.data ?? []}
      asked={asked}
      now={now}
    />
  );
}

function LoopFrame({
  tab,
  cycles,
  cyclesResults,
  cycleChanges,
  history,
  loop,
  cycleResults,
  dayResults,
  chartResults,
  range,
  onRangeChange,
  changes,
  mentions,
  milestones,
  alerts,
  asked,
  now,
}: Omit<
  React.ComponentProps<typeof LoopOverview>,
  "row" | "status" | "pause" | "staging" | "onCancel" | "onDone" | "committedAt" | "decisionsInTotal" | "launchedAt"
> & {
  tab: LoopTab;
  cycles: LoopCycleDetail[];
  cyclesResults: (LoopResults | undefined)[];
  cycleChanges: ChangeEntry[];
  history: {
    cycles: LoopCycleDetail[];
    entries: HistoryEntry[];
    counts: HistoryCounts | undefined;
    total: HistoryCounts | undefined;
    filters: HistoryFilters;
    addressed: HistoryOpen | null;
    more: boolean;
    loadingMore: boolean;
    onLoadMore: () => void;
  };
  loop: Loop;
  /** `?do=`: a step another page asked this one to open, such as the palette's Pause… */
  asked: string | null;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const { staging, actionRef, triggerRef, open, cancel, finish } = useStagedAction(loop.state);
  const canEdit = user?.role !== "viewer";
  const [noteAsked, setNoteAsked] = useState(0);
  useEffect(() => {
    if (asked === null) return;
    const step = askedStep(asked, tab, { state: loop.state, paused_from: loop.paused_from }, canEdit);
    if (step === "note") setNoteAsked((count) => count + 1);
    else if (step) open(step);
    window.history.replaceState(null, "", window.location.pathname);
  }, [asked, tab, loop.state, loop.paused_from, canEdit, open]);
  const { edits: staged } = useStagedEdits();
  const edits = useMemo(() => activeEdits(staged), [staged]);
  const check = useEditsCheck(loop, edits, canEdit);
  const selection = useHistorySelection({
    loop,
    entries: history.entries,
    filters: history.filters,
    addressed: history.addressed,
  });
  const panel = tab === "history" ? selection.change : undefined;
  const mentionPanel = tab === "history" ? selection.mention : undefined;
  const pin = usePin({ kind: "loop", ref: loop.id, name: loop.name, key: loop.key, state: loop.state });
  const status = loopStatus(loop.state, cycleResults);
  const pause = pauseOf(loop, changes);
  const row = statusRow({
    kind: "loop",
    status,
    alert: alerts.some(isOpen),
    pausedBy: pause ? (pause.byQbrix ? "qbrix" : "person") : undefined,
  });
  const paused = loop.state === "paused";
  const retired = loop.state === "retired";
  const draft = loop.state === "draft";
  const retirable = loop.state === "live" || loop.state === "committed" || paused;
  const stage = (action: StagedAction) =>
    stepTab(action) === tab ? open(action) : router.push(stepHref(loop.key, action));
  const menu = [
    pin.menuItem,
    ...(draft ? [{ label: "Delete draft", tone: "danger" as const, canEdit, onSelect: () => stage("delete") }] : []),
    ...(retirable ? [{ label: "Retire loop", tone: "danger" as const, canEdit, onSelect: () => stage("retire") }] : []),
  ];
  const committedAt = useMemo(() => {
    const at = changes.find((entry) => entry.kind === "loop.commit")?.at;
    return at ? Date.parse(at) : undefined;
  }, [changes]);
  const decisionsInTotal = useMemo(() => {
    if (loop.state !== "retired" || cyclesResults.length === 0 || cyclesResults.some((results) => !results)) return undefined;
    return cyclesResults.reduce(
      (total, results) => total + (results?.share?.options.reduce((sum, option) => sum + option.decisions, 0) ?? 0),
      0,
    );
  }, [loop.state, cyclesResults]);
  const launchedAt = useMemo(() => {
    const starts = cycles.flatMap((cycle) => (cycle.started_at ? [Date.parse(cycle.started_at)] : []));
    return starts.length > 0 ? Math.min(...starts) : undefined;
  }, [cycles]);

  const tabs = [
    { key: "overview", label: "Overview", href: routes.loop(loop.key) },
    { key: "brief", label: "Brief", href: routes.loopBrief(loop.key), staged: canEdit && stagedOn("brief", edits) },
    {
      key: "delivery",
      label: "Delivery",
      href: routes.loopDelivery(loop.key),
      staged: canEdit && stagedOn("delivery", edits),
    },
    { key: "cycles", label: "Cycles", count: loop.cycle?.number, href: routes.loopCycles(loop.key) },
    {
      key: "history",
      label: "History",
      count: history.total?.all,
      href: routes.loopHistory(loop.key),
    },
  ];

  return (
    <ObjectPage
      crumbs={[{ label: "Loops", href: routes.home }, { label: loop.name }]}
      menu={<Menu items={menu} />}
      tabs={tabs}
      activeTab={tab}
      staged={<LoopStagedBar loop={loop} check={check} canEdit={canEdit} />}
      reads={retired ? undefined : <Preview loop={loop} />}
      actions={
        staging || tab !== "overview" ? undefined : draft ? (
          <Button ref={triggerRef("launch", "delete")} size="sm" onClick={() => open("launch")}>
            <Rocket size={13} />
            Launch
          </Button>
        ) : paused ? (
          <Button ref={triggerRef("resume", "retire")} size="sm" onClick={() => open("resume")}>
            <Play size={13} />
            Resume
          </Button>
        ) : loop.state === "live" || loop.state === "committed" ? (
          <>
            {loop.state === "live" ? (
              <Button ref={triggerRef("commit", "retire")} variant="secondary" size="sm" onClick={() => open("commit")}>
                <Check size={13} />
                Commit
              </Button>
            ) : (
              <Button ref={triggerRef("reopen", "retire")} variant="secondary" size="sm" onClick={() => open("reopen")}>
                <RotateCcw size={13} />
                Reopen
              </Button>
            )}
            <Button ref={triggerRef("pause")} variant="secondary" size="sm" onClick={() => open("pause")}>
              <Pause size={13} />
              Pause
            </Button>
          </>
        ) : undefined
      }
      canEdit={canEdit}
      viewOnly={`Ask ${loop.owner.name} to ${paused ? "resume" : "change"} this loop`}
      railClassName={panel || mentionPanel ? PANEL_RAIL : undefined}
      railBodyClassName={panel || mentionPanel ? PANEL_RAIL_BODY : undefined}
      rail={
        mentionPanel ? (
          <MentionPanel mention={mentionPanel} />
        ) : panel ? (
          <ChangePanel
            entry={panel}
            canEdit={canEdit}
            refusal={selection.refusal}
            reason={selection.reason}
            pending={selection.pending}
            foldOpen={false}
            confirming={selection.confirming}
            now={now}
            onReason={selection.setReason}
            onUndo={selection.undo}
            onDismiss={() => focusRow(panel.id)}
            onOpen={selection.open}
            onExpand={() => undefined}
          />
        ) : (
          <>
            {tab === "overview" && row.orb === "breathing" && (
              <OrbWord line="Nothing needs you on this loop.">
                If something&apos;s off, qbrix pauses it and tells you in your inbox.
              </OrbWord>
            )}
            <LoopRail loop={loop} pause={pause} results={cycleResults} now={now} />
          </>
        )
      }
      bodyClassName="relative isolate"
    >
      {tab === "brief" && <BriefTab loop={loop} results={cycleResults} check={check} canEdit={canEdit} />}
      {tab === "delivery" && <DeliveryTab loop={loop} check={check} canEdit={canEdit} />}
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
      {tab === "history" && (
        <HistoryTab
          loop={loop}
          status={status}
          cycles={history.cycles}
          entries={history.entries}
          counts={history.counts}
          filters={history.filters}
          selection={selection}
          canEdit={canEdit}
          noteAsked={noteAsked}
          now={now}
          more={history.more}
          loadingMore={history.loadingMore}
          onLoadMore={history.onLoadMore}
        />
      )}
      {tab === "overview" && (
        <LoopOverview
          loop={loop}
          row={row}
          status={status}
          pause={pause}
          alerts={alerts}
          cycleResults={cycleResults}
          dayResults={dayResults}
          chartResults={chartResults}
          range={range}
          onRangeChange={onRangeChange}
          changes={changes}
          mentions={mentions}
          milestones={milestones}
          committedAt={committedAt}
          decisionsInTotal={decisionsInTotal}
          launchedAt={launchedAt}
          now={now}
          staging={canEdit ? staging : null}
          onCancel={cancel}
          onDone={finish}
        />
      )}
    </ObjectPage>
  );
}
