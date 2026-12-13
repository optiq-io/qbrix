import { MetricRef } from "@qbrix/ui/components/entity";
import { Health, type Signal } from "@qbrix/ui/components/health";
import { Property, RailSection } from "@qbrix/ui/components/object-page";
import { Wire } from "@qbrix/ui/components/wire";
import { routes } from "@/config/routes";
import type { Loop, LoopResults } from "@/lib/api/types";
import { engineLabel } from "@/lib/loop/engine";
import { audienceLine, rolloutLine, scheduleLine } from "@/lib/loop/delivery";
import { capital } from "@/lib/loop/edits";
import { committedName, DRAFT_SIGNALS, fallbackName, healthSignals, windowLabel } from "@/lib/loop/fact";
import { pausedErrors, type Pause } from "@/lib/loop/pause";
import { LOOP_STATE } from "@/lib/loop/status";

/** a paused or retired loop makes no decisions, so nothing measures their errors */
function unmeasured(state: Loop["state"], pause: Pause | null): Signal | undefined {
  if (state === "paused") return pausedErrors(pause);
  if (state === "retired") return { label: "Decision errors", value: "—" };
  return undefined;
}

export function LoopRail({
  loop,
  pause,
  results,
  now,
}: {
  loop: Loop;
  pause: Pause | null;
  results: LoopResults | undefined;
  now: number;
}) {
  const signals =
    loop.state === "draft"
      ? DRAFT_SIGNALS
      : healthSignals(results, now, unmeasured(loop.state, pause));

  return (
    <>
      <RailSection title="Loop">
        <Property label="State" value={LOOP_STATE[loop.state].label} state={LOOP_STATE[loop.state].state} />
        {loop.state === "committed" && <Property label="Committed to" value={committedName(loop)} />}
        <Property label="Cycle" value={loop.cycle ? `${loop.cycle.number} of ${loop.cycle.number}` : "none yet"} />
        <Property label="Engine" value={engineLabel(loop.cycle?.engine ?? loop.engine, loop.cycle?.engine_version)} />
        <Property label="Metric" value={<MetricRef name={loop.metric.name} href={routes.metric(loop.metric.name)} />} />
        <Property label="Window" value={windowLabel(loop.metric.window_seconds)} />
      </RailSection>
      <RailSection title="Delivery">
        <Property label="Audience" value={<span title={audienceLine(loop.delivery.audience)}>{capital(audienceLine(loop.delivery.audience))}</span>} />
        <Property label="Rollout" value={rolloutLine(loop.delivery.rollout)} />
        <Property label="Schedule" value={<span title={scheduleLine(loop.delivery.schedule)}>{capital(scheduleLine(loop.delivery.schedule))}</span>} />
        <Property label="Fallback" value={fallbackName(loop)} />
      </RailSection>
      {signals.length > 0 && <Health signals={signals} />}
      {loop.state !== "retired" && <Wire loopKey={loop.key} metricName={loop.metric.name} />}
    </>
  );
}
