import { Change, HISTORY_LINE_INSET } from "@qbrix/ui/components/change";
import { MentionRow } from "@qbrix/ui/components/github";
import { RailLine, TimeRail, type RailEntry } from "@qbrix/ui/components/time-rail";
import type { ChangeEntry, HistoryEntry, LoopCycle, MentionEntry } from "@/lib/api/types";
import { toChangeData, toRailEntry } from "@/lib/loop/event";
import { nowLine } from "@/lib/loop/fact";
import { toMentionData, toMentionRailEntry } from "@/lib/loop/mention";
import type { LoopStatus } from "@/lib/header/status";

export function historyRowId(entryId: string) {
  return `change-${entryId}`;
}

/** the newest few of a loop's changes and mentions together, newest first */
export function recentEntries(changes: ChangeEntry[], mentions: MentionEntry[], count: number): HistoryEntry[] {
  const time = (entry: HistoryEntry) => (entry.at ? Date.parse(entry.at) : 0);
  return [
    ...changes.slice(0, count).map((entry): HistoryEntry => ({ ...entry, type: "change" })),
    ...mentions.slice(0, count),
  ]
    .sort((a, b) => time(b) - time(a))
    .slice(0, count);
}

export function RecentHistory({
  entries,
  cycle,
  status,
  selected,
  now,
  heading = true,
}: {
  /** newest first */
  entries: HistoryEntry[];
  /** a draft has none, and so no Now on its rail */
  cycle: LoopCycle | null;
  status: LoopStatus;
  selected: string | null;
  now: number;
  /** false where the tab already says it is the history */
  heading?: boolean;
}) {
  const started = cycle?.started_at ? Date.parse(cycle.started_at) : now;
  const running = cycle && !cycle.ended_at;
  const rail: RailEntry[] = [
    ...(running ? [{ key: "now", kind: "now", at: "Now", state: "live" } satisfies RailEntry] : []),
    ...entries.map((entry) =>
      entry.type === "mention" ? toMentionRailEntry(entry, started, now) : toRailEntry(entry, started, now),
    ),
  ];

  return (
    <section className="flex flex-col gap-3">
      {heading && <h2 className="n-support font-medium text-n-text-1">History</h2>}
      <TimeRail entries={rail}>
        {running && (
          <RailLine entry="now" className="n-meta pb-2 pl-3 text-n-text-3">
            {nowLine(status, cycle, now)}
          </RailLine>
        )}
        {entries.map((entry) => (
          <RailLine key={entry.id} entry={entry.id} inset={HISTORY_LINE_INSET} className="n-body">
            <div id={historyRowId(entry.id)}>
              {entry.type === "mention" ? (
                <MentionRow mention={toMentionData(entry, now)} selected={selected === entry.id} />
              ) : (
                <Change layout="history" change={toChangeData(entry, now)} selected={selected === entry.id} />
              )}
            </div>
          </RailLine>
        ))}
      </TimeRail>
    </section>
  );
}
