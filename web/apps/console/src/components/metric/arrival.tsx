import { cn } from "@qbrix/ui/lib/utils";
import type { MetricDetail } from "@/lib/api/types";
import { windowLabel } from "@/lib/loop/fact";
import { share, shortSpan } from "@/lib/metric/page";
import { Part } from "./part";

const TICKS = [0, 6, 12, 18, 24];

export function Arrival({ metric, since }: { metric: MetricDetail; since: string | undefined }) {
  const { arrival } = metric.health;
  const peak = Math.max(1, ...arrival.buckets);
  const window = arrival.buckets.slice(0, 24);
  const late = arrival.buckets[24] ?? 0;

  if (arrival.outcomes === 0) {
    return (
      <Part title="When outcomes arrive" note={`version ${metric.version}${since ? ` · since ${since}` : ""}`}>
        <div className="flex flex-col gap-1 rounded-n-panel bg-n-fill-1 px-4 py-6">
          <p className="n-body text-n-text-1">No outcomes under {metric.version} yet.</p>
          <p className="n-meta text-n-text-3">The chart fills in as decisions made from now get their outcomes.</p>
        </div>
      </Part>
    );
  }

  const marks = [
    arrival.half_seconds !== null && `half by ${shortSpan(arrival.half_seconds)}`,
    arrival.p99_seconds !== null && `99% by ${shortSpan(arrival.p99_seconds)}`,
    arrival.late_share !== null && arrival.late_share > 0 && `${share(arrival.late_share)} late, after the window`,
  ].filter((mark): mark is string => Boolean(mark));

  return (
    <Part
      title="When outcomes arrive"
      note={`version ${metric.version} · last 7 days · ${arrival.outcomes.toLocaleString("en")} outcomes`}
    >
      <figure className="flex flex-col gap-2">
        <div
          role="img"
          aria-label={`Outcomes across the ${windowLabel(metric.window_seconds)} window: ${marks.join(", ")}`}
          className="flex h-24 items-end gap-px border-b border-n-line"
        >
          {window.map((count, at) => (
            <span key={at} className="flex-1 bg-n-viz-2" style={{ height: `${(count / peak) * 100}%` }} />
          ))}
          <span aria-hidden className="mx-1 h-full w-px shrink-0 bg-n-text-3" />
          <span
            className={cn("w-[3%] shrink-0", late > 0 ? "bg-n-part-fg" : "bg-transparent")}
            style={{ height: `${(late / peak) * 100}%` }}
          />
        </div>
        <div className="n-label relative h-4 font-normal text-n-text-3">
          <div className="absolute inset-y-0 left-0 right-[calc(3%+9px)]">
            {TICKS.map((tick) => (
              <span
                key={tick}
                className={cn("absolute whitespace-nowrap", tick === 0 ? "" : tick === 24 ? "-translate-x-full" : "-translate-x-1/2")}
                style={{ left: `${(tick / 24) * 100}%` }}
              >
                {tick === 0 ? "decision" : shortSpan((metric.window_seconds * tick) / 24)}
              </span>
            ))}
          </div>
        </div>
        <figcaption className="n-meta flex gap-4 text-n-text-2">
          {marks.map((mark) => (
            <span key={mark}>{mark}</span>
          ))}
        </figcaption>
      </figure>
    </Part>
  );
}
