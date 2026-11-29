import { StateDot } from "@qbrix/ui/next/state";
import type { Loop } from "@/lib/api/types";
import { LOOP_STATE } from "@/lib/loop/status";

export function TitleLine({ loop, children }: { loop: Loop; children?: React.ReactNode }) {
  const { label, state } = LOOP_STATE[loop.state];
  const cycle = loop.cycle ? ` · cycle ${loop.cycle.number}` : "";

  return (
    <div className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-2">
      <h1 className="text-[28px] font-normal leading-[34px] tracking-[-0.5px] text-n-text-1">{loop.name}</h1>
      <span className="n-meta ml-1 text-n-text-3">{loop.key}</span>
      <span className="n-meta flex items-center gap-1.5 text-n-text-2">
        {state && <StateDot state={state} />}
        {label}
        {cycle}
      </span>
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </div>
  );
}
