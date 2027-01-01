"use client";

import { useCallback, useMemo, useState } from "react";
import { ShareChart } from "@qbrix/ui/components/share-chart";
import { Header } from "@/components/header/header";
import { alertEvents, alertPins, warnedSince } from "@/lib/alert/alert";
import type { Alert, ChangeEntry, Loop, LoopMilestone, LoopResults, MentionEntry, ResultsRange } from "@/lib/api/types";
import type { HeaderEvent } from "@/lib/header/token";
import { facts } from "@/lib/header/fact";
import { eyebrow, type StatusRow, type LoopStatus } from "@/lib/header/status";
import type { StagedAction } from "@/lib/loop/action";
import { chancesStretch } from "@/lib/loop/chances";
import { isQbrixPause, milestoneToHeaderEvent, toHeaderEvent, toPin } from "@/lib/loop/event";
import { chartCaption, loopCounters, loopFacts } from "@/lib/loop/fact";
import { newestMergedPullRequest } from "@/lib/loop/mention";
import type { Pause } from "@/lib/loop/pause";
import { DraftOverview } from "./draft-overview";
import { historyRowId, recentEntries, RecentHistory } from "./history";
import { PausedOverview } from "./paused-overview";
import { isStateAction, StateConsequence } from "./state-action";

const RECENT = 5;

/** qbrix's own pause is told by its alert, so its change isn't a second item */
export function loopEvents(changes: ChangeEntry[], milestones: LoopMilestone[], alerts: Alert[], now: number): HeaderEvent[] {
  return [
    ...changes.filter((entry) => !isQbrixPause(entry)).map((entry) => toHeaderEvent(entry)),
    ...milestones.map(milestoneToHeaderEvent),
    ...alertEvents(alerts, now),
  ];
}

export function LoopOverview({
  loop,
  row,
  status,
  pause,
  alerts,
  cycleResults,
  dayResults,
  chartResults,
  range,
  onRangeChange,
  changes,
  mentions,
  milestones,
  committedAt,
  decisionsInTotal,
  launchedAt,
  now,
  staging,
  onCancel,
  onDone,
}: {
  loop: Loop;
  row: StatusRow;
  status: LoopStatus;
  pause: Pause | null;
  /** the loop's alerts, open or ended, newest first */
  alerts: Alert[];
  cycleResults: LoopResults | undefined;
  dayResults: LoopResults | undefined;
  chartResults: LoopResults | undefined;
  range: ResultsRange;
  onRangeChange: (range: ResultsRange) => void;
  changes: ChangeEntry[];
  mentions: MentionEntry[];
  milestones: LoopMilestone[];
  committedAt: number | undefined;
  decisionsInTotal: number | undefined;
  launchedAt: number | undefined;
  now: number;
  staging: StagedAction | null;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const events = useMemo(() => loopEvents(changes, milestones, alerts, now), [changes, milestones, alerts, now]);
  const started = loop.cycle?.started_at ? Date.parse(loop.cycle.started_at) : null;
  const pins = useMemo(
    () => [
      ...changes.filter((entry) => started !== null && entry.at && Date.parse(entry.at) >= started).map(toPin),
      ...alertPins(alerts, now).filter((pin) => started !== null && pin.at >= started),
    ],
    [changes, alerts, started, now],
  );
  const onPin = useCallback((entryId: string) => {
    setSelected(entryId);
    document.getElementById(historyRowId(entryId))?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);

  const share = chartResults?.share;

  return (
    <div className="flex flex-col gap-8">
      <Header
        name={loop.name}
        row={row}
        eyebrow={eyebrow(row, cycleResults ? loopCounters(cycleResults, now) : {})}
        events={events}
        facts={facts(row, loopFacts(status, loop, { cycle: cycleResults, day: dayResults, pause, milestones, committedAt, decisionsInTotal, launchedAt }, now))}
      />
      {loop.state === "draft" && (
        <DraftOverview
          loop={loop}
          results={cycleResults}
          code={newestMergedPullRequest(mentions)}
          staging={staging}
          onCancel={onCancel}
          onDone={onDone}
        />
      )}
      {share && chartResults && (
        <ShareChart
          since={Date.parse(share.since)}
          until={Date.parse(share.until)}
          options={share.options.map(({ key, name }) => ({ key, name }))}
          columns={share.series.map((point) => ({ at: Date.parse(point.at), decisions: point.decisions }))}
          pins={pins}
          onPin={onPin}
          range={range}
          onRangeChange={onRangeChange}
          caption={chartCaption(chartResults, range, status === "warming_up")}
          frozen={loop.state === "paused" || loop.state === "retired"}
          fadeSince={warnedSince(alerts)}
          marked={chancesStretch(loop.cycle, now, loop.state === "committed" ? committedAt : undefined)}
        />
      )}
      {loop.state === "paused" && (
        <PausedOverview
          loop={loop}
          pause={pause}
          results={cycleResults}
          now={now}
          staging={staging === "resume"}
          onCancel={onCancel}
          onDone={onDone}
        />
      )}
      {isStateAction(staging) && (
        <StateConsequence
          key={staging}
          action={staging}
          loop={loop}
          results={cycleResults}
          onCancel={onCancel}
          onDone={onDone}
        />
      )}
      {loop.cycle && loop.state !== "draft" && (
        <RecentHistory
          entries={recentEntries(changes, mentions, RECENT)}
          cycle={loop.cycle}
          status={status}
          selected={selected}
          now={now}
        />
      )}
    </div>
  );
}
