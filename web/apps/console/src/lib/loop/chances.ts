import { format } from "date-fns";
import type { LoopCycle, SetChances } from "@/lib/api/types";

export function chancesOf(cycle: Pick<LoopCycle, "controls"> | null | undefined): SetChances | undefined {
  return cycle?.controls?.chances ?? undefined;
}

/** the cycle's chances while they still draw, as a line says them */
export function runningChances(cycle: Pick<LoopCycle, "controls"> | null | undefined, now: number): string | undefined {
  const chances = chancesOf(cycle);
  if (!chances || chances.ended_at) return undefined;
  if (chances.until && Date.parse(chances.until) <= now) return undefined;
  const length = chances.until
    ? `until ${format(Date.parse(chances.until), "d MMM HH:mm")}`
    : `for ${(chances.decisions ?? 0).toLocaleString("en")} decisions`;
  return `set chances ${chances.split} ${length}`;
}

/** the part of a cycle its set chances drew, in ms; `committed` is since when it served one option */
export function chancesStretch(
  cycle: Pick<LoopCycle, "controls" | "started_at"> | null | undefined,
  now: number,
  committed?: number,
): { from: number; to: number; label: string } | undefined {
  const chances = chancesOf(cycle);
  if (!chances || !cycle?.started_at) return undefined;
  const ended = chances.ended_at ?? chances.until;
  return {
    from: Date.parse(cycle.started_at),
    to: Math.min(ended ? Date.parse(ended) : now, committed ?? now, now),
    label: `set chances ${chances.split}`,
  };
}
