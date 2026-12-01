import { cn } from "@qbrix/ui/lib/utils";
import type { MetricListHealth } from "@/lib/api/types";
import { windowLabel } from "@/lib/loop/fact";

const WINDOW_SLICES = 24;

function height(count: number, peak: number, floor: number): string {
  if (count <= 0) return "0px";
  return `max(${floor}px, ${(count / peak) * 100}%)`;
}

export function ArrivalStrip({ health, windowSeconds }: { health: MetricListHealth; windowSeconds: number }) {
  const slices = health.buckets.slice(0, WINDOW_SLICES);
  const late = health.buckets[WINDOW_SLICES] ?? 0;
  const peak = Math.max(1, ...health.buckets);
  const outcomes = health.buckets.reduce((sum, count) => sum + count, 0);

  return (
    <figure className="flex w-full flex-col gap-1 pt-1">
      <div
        role="img"
        aria-label={
          outcomes === 0
            ? "No outcomes in the last 7 days"
            : `When outcomes arrive across the ${windowLabel(windowSeconds)} window${late > 0 ? ", with some late" : ""}`
        }
        className="flex h-9 items-end gap-0.5 border-b border-n-line"
      >
        {slices.map((count, at) => (
          <span
            key={at}
            className="flex-1 bg-n-viz-2 transition-[height] duration-500"
            style={{ height: height(count, peak, 1) }}
          />
        ))}
        <span aria-hidden className="h-full w-px shrink-0 bg-n-text-3" />
        <span
          className="w-2 shrink-0 bg-n-part-fg transition-[height] duration-500"
          style={{ height: height(late, peak, 1) }}
        />
      </div>
      <figcaption className="n-label flex justify-between font-normal text-n-text-3">
        <span>decision</span>
        <span>
          window closes
          {late > 0 && <span className="text-n-part-fg"> · late</span>}
        </span>
      </figcaption>
    </figure>
  );
}

export function Pulse({ pulse, name }: { pulse: number[]; name: string }) {
  const peak = Math.max(1, ...pulse);
  const total = pulse.reduce((sum, count) => sum + count, 0);

  return (
    <div
      role="img"
      aria-label={`${name}: ${total.toLocaleString("en")} outcomes in the last 30 minutes`}
      className="mt-5 flex h-5 items-end gap-px"
    >
      {pulse.map((count, at) => (
        <span
          key={at}
          className={cn("w-[3px] shrink-0 transition-[height] duration-500", count > 0 ? "bg-n-ink" : "bg-n-line")}
          style={{ height: count > 0 ? height(count, peak, 2) : "1px" }}
        />
      ))}
    </div>
  );
}
