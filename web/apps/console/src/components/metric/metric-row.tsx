"use client";

import { LoopRef, MetricRef } from "@qbrix/ui/components/entity";
import type { ListColumn } from "@qbrix/ui/components/list";
import { Menu } from "@qbrix/ui/components/menu";
import { StateDot } from "@qbrix/ui/components/state";
import { usePin } from "@/components/shell/pinned";
import { routes } from "@/config/routes";
import type { Metric, MetricLoop } from "@/lib/api/types";
import { healthLine, metricLine } from "@/lib/metric/list";
import { ArrivalStrip, Pulse } from "./row-chart";

function Subject({ metric }: { metric: Metric }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <MetricRef name={metric.name} href={routes.metric(metric.name)} className="n-body truncate font-medium" />
      <span className="n-body text-n-text-1">{metric.semantic}</span>
      <span className="n-meta text-n-text-3">{metricLine(metric)}</span>
      <span className="n-meta text-n-text-3">{healthLine(metric)}</span>
    </div>
  );
}

function LoopState({ state }: { state: MetricLoop["state"] }) {
  if (state === "draft" || state === "retired") return <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-n-line" />;
  return <StateDot state={state === "paused" ? "part" : "ok"} />;
}

function UsedBy({ metric }: { metric: Metric }) {
  if (metric.loops.length === 0) return <span className="n-meta text-n-text-3">no loop yet</span>;
  return (
    <ul className="flex flex-col gap-1">
      {metric.loops.map((loop) => (
        <li key={loop.id} className="flex min-w-0 flex-col">
          <span className="n-body flex min-w-0 items-center gap-2">
            <LoopState state={loop.state} />
            <LoopRef name={loop.name} href={routes.loop(loop.key)} className="truncate" />
          </span>
          <span className="n-meta pl-3.5 text-n-text-3">{loop.state}</span>
        </li>
      ))}
    </ul>
  );
}

function MetricMenu({ metric }: { metric: Metric }) {
  const pin = usePin({ kind: "metric", ref: metric.id, name: metric.name, key: metric.name, state: null });
  return <Menu items={[pin.menuItem]} label={`More actions for ${metric.name}`} />;
}

export function metricColumns(stoppedSince: Map<string, number>, now: number): ListColumn<Metric>[] {
  return [
    { key: "metric", label: "Metric", render: (metric) => <Subject metric={metric} /> },
    {
      key: "arrival",
      label: "When outcomes arrive, across the window",
      width: "250px",
      render: (metric) =>
        metric.health && (
          <ArrivalStrip
            health={metric.health}
            windowSeconds={metric.window_seconds}
            faded={stoppedSince.has(metric.id)}
          />
        ),
    },
    {
      key: "pulse",
      label: "Last 30 minutes",
      width: "120px",
      render: (metric) =>
        metric.health && (
          <Pulse pulse={metric.health.pulse} name={metric.name} stoppedSince={stoppedSince.get(metric.id)} now={now} />
        ),
    },
    { key: "used", label: "Used by", width: "128px", render: (metric) => <UsedBy metric={metric} /> },
    { key: "menu", label: "", width: "28px", render: (metric) => <MetricMenu metric={metric} /> },
  ];
}
