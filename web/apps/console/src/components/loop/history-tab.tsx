"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { MessageSquarePlus, Users } from "lucide-react";
import { Button } from "@qbrix/ui/components/button";
import { Change, HISTORY_LINE_INSET } from "@qbrix/ui/components/change";
import { MentionRow } from "@qbrix/ui/components/github";
import { FilterChoice } from "@qbrix/ui/components/list";
import { Segmented } from "@qbrix/ui/components/segmented";
import { StateBadge } from "@qbrix/ui/components/state";
import { RailLine, TimeRail } from "@qbrix/ui/components/time-rail";
import { changeRowId, useChangeKeys } from "@/components/change/use-keyboard";
import { loops } from "@/lib/api/loops";
import { queryKeys } from "@/lib/api/query-keys";
import type { HistoryCounts, HistoryEntry, Loop, LoopCycleDetail } from "@/lib/api/types";
import type { ChangeWho } from "@/lib/change/filter";
import { canUndo } from "@/lib/change/row";
import type { LoopStatus } from "@/lib/header/status";
import { cycleDates } from "@/lib/loop/cycle";
import { engineLabel } from "@/lib/loop/engine";
import { toChangeData } from "@/lib/loop/event";
import { nowLine } from "@/lib/loop/fact";
import {
  choose,
  historyParams,
  historyRail,
  historySections,
  NO_HISTORY_FILTERS,
  noneMatch,
  sectionKey,
  type HistoryFilters,
  type HistoryShow,
} from "@/lib/loop/history";
import { toMentionData } from "@/lib/loop/mention";
import { LOOP_STATE } from "@/lib/loop/status";
import type { HistorySelection } from "./history-selection";
import { NoteComposer } from "./note-composer";
import { TitleLine } from "./title-line";

const POLL_MS = 30_000;

type WhoChoice = ChangeWho | "everyone";

export function useHistory(key: string, filters: HistoryFilters, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: queryKeys.loops.history(key, filters),
    queryFn: ({ pageParam }) => loops.history(key, filters, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled,
    // a poll refetches every page, so only the first screen stays live
    refetchInterval: (query) => ((query.state.data?.pages.length ?? 0) > 1 ? false : POLL_MS),
  });
}

function CycleHeading({ loop, cycle, now }: { loop: Loop; cycle: LoopCycleDetail; now: number }) {
  const badge = cycle.ended_at ? { label: "Ended", state: undefined } : LOOP_STATE[loop.state];
  return (
    <div className="flex flex-wrap items-center gap-2 py-2 pl-3">
      <h2 className="n-support font-medium text-n-text-1">Cycle {cycle.number}</h2>
      <StateBadge state={badge.state}>{badge.label}</StateBadge>
      <span className="n-meta text-n-text-2">
        {[cycleDates(cycle, now), engineLabel(cycle.engine, cycle.engine_version)].filter(Boolean).join("  ·  ")}
      </span>
    </div>
  );
}

export function HistoryTab({
  loop,
  status,
  cycles,
  entries,
  counts,
  filters,
  selection,
  canEdit,
  noteAsked,
  now,
  more,
  loadingMore,
  onLoadMore,
}: {
  loop: Loop;
  status: LoopStatus;
  /** newest first */
  cycles: LoopCycleDetail[];
  /** newest first, across the pages read so far */
  entries: HistoryEntry[];
  counts: HistoryCounts | undefined;
  filters: HistoryFilters;
  selection: HistorySelection;
  canEdit: boolean;
  /** counts the times the composer was asked for from the address, so each ask opens it */
  noteAsked: number;
  now: number;
  more: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}) {
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    if (noteAsked > 0) setWriting(true);
  }, [noteAsked]);
  const running = Boolean(loop.cycle && !loop.cycle.ended_at);
  const sections = useMemo(() => historySections(entries, cycles), [entries, cycles]);
  const rail = useMemo(() => historyRail(sections, running, now), [sections, running, now]);
  const filtered = historyParams(filters).size > 0;
  const onlyCreation = !filtered && !more && entries.length === 1 && entries[0].type === "change" && entries[0].kind === "loop.create";

  const keys = useMemo(() => entries.map((entry) => entry.id), [entries]);
  useChangeKeys({
    keys,
    selected: selection.selected,
    onSelect: selection.open,
    onUndo: () => {
      if (canEdit && selection.change && canUndo(selection.change)) selection.confirmUndo(selection.change.id);
    },
    onEscape: () => {
      if (selection.selected) selection.close();
    },
  });

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = sentinel.current;
    if (!element || !more || loadingMore) return;
    const observer = new IntersectionObserver(
      ([seen]) => {
        if (seen.isIntersecting) onLoadMore();
      },
      { rootMargin: "400px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [more, loadingMore, onLoadMore, entries.length]);

  return (
    <div className="flex flex-col gap-6">
      <TitleLine loop={loop}>
        {canEdit && !writing && (
          <Button variant="secondary" size="sm" onClick={() => setWriting(true)}>
            <MessageSquarePlus size={13} />
            Add a note
          </Button>
        )}
      </TitleLine>

      <div className="flex flex-wrap items-center gap-3">
        <Segmented<HistoryShow>
          label="Show"
          boxed
          value={filters.show}
          options={[
            { value: "all", label: "All", count: counts?.all },
            { value: "changes", label: "Changes", count: counts?.changes },
            { value: "notes", label: "Notes", count: counts?.notes },
            { value: "github", label: "GitHub", count: counts?.github },
          ]}
          onChange={(show) => selection.filter(choose(filters, { show }))}
        />
        <FilterChoice<WhoChoice>
          label="Who"
          icon={Users}
          className="ml-auto"
          value={filters.who ?? "everyone"}
          options={[
            { value: "everyone", label: "Everyone" },
            { value: "member", label: "People" },
            { value: "connection", label: "Agents" },
            { value: "qbrix", label: "qbrix" },
          ]}
          onChange={(who) => selection.filter(choose(filters, { who: who === "everyone" ? null : who }))}
        />
      </div>

      {canEdit && writing && (
        <NoteComposer
          loopKey={loop.key}
          filters={filters}
          onCancel={() => setWriting(false)}
          onDone={() => setWriting(false)}
        />
      )}

      {entries.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p className="n-body text-n-text-2">{noneMatch(filters)}</p>
          {filtered && (
            <Button variant="secondary" size="sm" onClick={() => selection.filter(NO_HISTORY_FILTERS)}>
              Clear filters
            </Button>
          )}
        </div>
      ) : (
        <TimeRail entries={rail}>
          {running && loop.cycle && (
            <RailLine entry="now" className="n-meta pb-2 pl-3 text-n-text-3">
              {nowLine(status, loop.cycle, now)}
            </RailLine>
          )}
          {sections.map((section, at) => (
            <Fragment key={sectionKey(section, at)}>
              {section.cycle && (
                <RailLine entry={sectionKey(section, at)} className="n-support">
                  <CycleHeading loop={loop} cycle={section.cycle} now={now} />
                </RailLine>
              )}
              {section.entries.map((entry) => {
                if (entry.type === "mention") {
                  return (
                    <RailLine key={entry.id} entry={entry.id} inset={HISTORY_LINE_INSET} className="n-body">
                      <div id={changeRowId(entry.id)}>
                        <MentionRow
                          mention={toMentionData(entry, now)}
                          selected={selection.selected === entry.id}
                          onSelect={() => selection.select(entry.id)}
                        />
                      </div>
                    </RailLine>
                  );
                }
                const data = toChangeData(entry, now);
                return (
                  <RailLine key={entry.id} entry={entry.id} inset={HISTORY_LINE_INSET} className="n-body">
                    <div id={changeRowId(entry.id)}>
                      <Change
                        layout="history"
                        change={
                          data.tag && entry.undone_by
                            ? { ...data, tag: { ...data.tag, href: selection.hrefFor(entry.undone_by.id) } }
                            : data
                        }
                        canEdit={canEdit}
                        selected={selection.selected === entry.id}
                        onSelect={() => selection.select(entry.id)}
                        actions={canUndo(entry) ? { undo: () => selection.confirmUndo(entry.id) } : undefined}
                      />
                    </div>
                  </RailLine>
                );
              })}
            </Fragment>
          ))}
        </TimeRail>
      )}
      {more && <div ref={sentinel} aria-hidden className="h-px" />}

      {onlyCreation && (
        <p className="n-body pl-[80px] text-n-text-2">
          Every change and note to this loop appears here, newest first: who made it, through which connection, and why.
        </p>
      )}
    </div>
  );
}
