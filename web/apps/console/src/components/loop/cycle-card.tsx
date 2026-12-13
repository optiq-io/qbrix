import { ActorMark } from "@qbrix/ui/components/entity";
import { StateBadge } from "@qbrix/ui/components/state";
import { RailLine } from "@qbrix/ui/components/time-rail";
import { cn } from "@qbrix/ui/lib/utils";
import type { ChangeEntry, Loop, LoopCycleDetail, LoopResults } from "@/lib/api/types";
import { cycleDates, cycleFacts, cycleOptions, type CycleOptionRow } from "@/lib/loop/cycle";
import { engineLabel } from "@/lib/loop/engine";
import { actorOf, sentence } from "@/lib/loop/event";
import { LOOP_STATE } from "@/lib/loop/status";

export function cycleRailKey(cycle: Pick<LoopCycleDetail, "id">) {
  return `cycle-${cycle.id}`;
}

const BAR: Record<CycleOptionRow["tone"], string> = {
  ink: "bg-n-ink",
  "viz-2": "bg-n-viz-2",
  line: "bg-n-line",
};

export function CycleCard({
  loop,
  cycle,
  results,
  current,
  next,
  story,
  now,
}: {
  loop: Loop;
  cycle: LoopCycleDetail;
  results: LoopResults | undefined;
  current: LoopCycleDetail | undefined;
  next?: number;
  /** absent when older changes weren't read, so it would be only part of the story */
  story: ChangeEntry[] | undefined;
  now: number;
}) {
  const running = !cycle.ended_at;
  const badge = running ? LOOP_STATE[loop.state] : { label: "Ended", state: undefined };
  const options = cycleOptions(cycle, results, current);

  return (
    <article className="flex flex-col gap-3 rounded-n-panel border border-n-line bg-n-surface p-4">
      <RailLine entry={cycleRailKey(cycle)} className="n-support">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-medium text-n-text-1">Cycle {cycle.number}</h2>
          <StateBadge state={badge.state}>{badge.label}</StateBadge>
          <span className="n-meta text-n-text-2">{cycleDates(cycle, now)}</span>
          <span className="n-meta ml-auto text-n-text-2">{engineLabel(cycle.engine, cycle.engine_version)}</span>
        </div>
      </RailLine>

      <div className="grid grid-cols-[minmax(0,1fr)_220px] gap-8">
        <ul className="flex flex-col gap-2">
          {options.map((option) => (
            <li key={option.key} className="grid grid-cols-[150px_minmax(0,1fr)_36px_48px] items-center gap-2">
              <span className={cn("n-body truncate", option.dropped ? "text-n-text-3" : "text-n-text-1")}>
                {option.name}
              </span>
              <span className="h-2 overflow-hidden rounded-full bg-n-fill-2">
                <span className={cn("block h-full", BAR[option.tone])} style={{ width: `${option.width * 100}%` }} />
              </span>
              <span className={cn("n-meta text-right tabular-nums", option.tone === "ink" ? "text-n-text-1" : "text-n-text-2")}>
                {option.share}
              </span>
              <span className="n-label font-normal text-n-text-3">{option.dropped ? "dropped" : ""}</span>
            </li>
          ))}
        </ul>
        <dl className="flex flex-col gap-2">
          {cycleFacts(cycle, results, next).map(({ label, value }) => (
            <div key={label} className="n-meta flex justify-between gap-2">
              <dt className="text-n-text-3">{label}</dt>
              <dd className="tabular-nums text-n-text-1">{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {story && story.length > 0 && (
        <ul className="flex flex-col gap-1 border-t border-n-line-2 pt-3">
          {story.map((entry) => (
            <li key={entry.id}>
              <RailLine entry={entry.id} className="n-meta flex items-center gap-2 text-n-text-2">
                <ActorMark actor={actorOf(entry)} size={16} />
                <span className="min-w-0 truncate">{sentence(entry)}</span>
              </RailLine>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
