import type { MetricCounts } from "@/lib/api/types";
import { healthRead, type HealthProblem } from "@/lib/metric/page";
import { Part } from "./part";

const TONE: Record<HealthProblem, string> = {
  invalid: "bg-n-no-fg",
  unattributed: "bg-n-part-fg",
  late: "bg-n-part-fg",
  duplicate: "bg-n-viz-2",
};

export function OutcomeHealth({ counts }: { counts: MetricCounts }) {
  const read = healthRead(counts);
  if (!read) {
    return (
      <Part title="Outcome health" note="last 7 days">
        <p className="n-body text-n-text-3">No outcomes in the last 7 days.</p>
      </Part>
    );
  }

  return (
    <Part title="Outcome health" note={`last 7 days · ${read.outcomes.toLocaleString("en")} outcomes`}>
      <div aria-hidden className="flex h-1.5 gap-px overflow-hidden rounded-full">
        <span className="bg-n-ok-fg" style={{ flexGrow: counts.learned }} />
        {read.problems.map((problem) => (
          <span key={problem.key} className={TONE[problem.key]} style={{ flexGrow: problem.count, minWidth: 2 }} />
        ))}
      </div>
      <p className="n-body text-n-text-1">{read.lead}</p>
      {read.problems.length > 0 && (
        <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-4 gap-y-1.5">
          {read.problems.map((problem) => (
            <div key={problem.key} className="contents">
              <dt className="n-body flex items-center gap-2 text-n-text-1">
                <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${TONE[problem.key]}`} />
                {problem.label}
                <span className="tabular-nums text-n-text-3">{problem.count.toLocaleString("en")}</span>
              </dt>
              <dd className="n-meta self-center text-n-text-2">{problem.hint}</dd>
            </div>
          ))}
        </dl>
      )}
    </Part>
  );
}
