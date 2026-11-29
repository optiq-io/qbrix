import { AskYourAgent } from "@qbrix/ui/next/empty";
import { MetricRef } from "@qbrix/ui/next/entity";
import { Health } from "@qbrix/ui/next/health";
import { Property, RailSection } from "@qbrix/ui/next/object-page";
import { Wire } from "@qbrix/ui/next/wire";
import type { Loop, LoopResults } from "@/lib/api/types";
import { engineLabel } from "@/lib/loop/cycle";
import { DRAFT_SIGNALS, fallbackName, healthSignals, windowLabel } from "@/lib/loop/fact";
import { pausedErrors, type Pause } from "@/lib/loop/pause";
import { LOOP_STATE } from "@/lib/loop/status";

export function LoopRail({
  loop,
  pause,
  results,
  prompts,
  now,
}: {
  loop: Loop;
  pause: Pause | null;
  results: LoopResults | undefined;
  prompts: string[];
  now: number;
}) {
  const signals =
    loop.state === "draft"
      ? DRAFT_SIGNALS
      : healthSignals(results, now, loop.state === "paused" ? pausedErrors(pause) : undefined);

  return (
    <>
      <RailSection title="Loop">
        <Property label="State" value={LOOP_STATE[loop.state].label} state={LOOP_STATE[loop.state].state} />
        <Property label="Cycle" value={loop.cycle ? `${loop.cycle.number} of ${loop.cycle.number}` : "none yet"} />
        <Property label="Engine" value={engineLabel(loop.cycle?.engine ?? loop.engine, loop.cycle?.engine_version)} />
        <Property label="Metric" value={<MetricRef name={loop.metric.name} />} />
        <Property label="Window" value={windowLabel(loop.metric.window_seconds)} />
      </RailSection>
      <RailSection title="Delivery">
        <Property label="Audience" value="Everyone" />
        <Property label="Rollout" value="100%" />
        <Property label="Fallback" value={fallbackName(loop)} />
      </RailSection>
      {signals.length > 0 && <Health signals={signals} />}
      <Wire loopKey={loop.key} metricKind="outcome" />
      <AskYourAgent label="Ask your agent · about what's happening" prompts={prompts} className="mt-auto" />
    </>
  );
}
