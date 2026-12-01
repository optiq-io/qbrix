"use client";

import { useMemo } from "react";
import { LargerScreen } from "@qbrix/ui/next/larger-screen";
import { Header } from "@/components/next/header/header";
import { isOpen } from "@/lib/alert/alert";
import type { Alert, ChangeEntry, Loop, LoopMilestone, LoopResults } from "@/lib/api/types";
import { eyebrow, statusRow } from "@/lib/header/status";
import { loopCounters } from "@/lib/loop/fact";
import { pauseOf } from "@/lib/loop/pause";
import { loopStatus } from "@/lib/loop/status";
import { PhoneFrame } from "../shell/phone-frame";
import { loopEvents } from "./overview";

export function PhoneLoop({
  loop,
  results,
  changes,
  milestones,
  alerts,
  now,
}: {
  loop: Loop;
  results: LoopResults | undefined;
  changes: ChangeEntry[];
  milestones: LoopMilestone[];
  alerts: Alert[];
  now: number;
}) {
  const pause = pauseOf(loop, changes);
  const row = statusRow({
    kind: "loop",
    status: loopStatus(loop.state, results),
    alert: alerts.some(isOpen),
    pausedByPerson: pause ? !pause.byQbrix : false,
  });
  const events = useMemo(() => loopEvents(changes, milestones, alerts, now), [changes, milestones, alerts, now]);

  return (
    <PhoneFrame className="gap-6 px-4 pb-[max(28px,env(safe-area-inset-bottom))] pt-6">
      <Header
        name={loop.name}
        row={row}
        eyebrow={eyebrow(row, results ? loopCounters(results, now) : {})}
        events={events}
        shortcuts={false}
      />
      <div className="mt-auto">
        <LargerScreen title="Loops open on a larger screen" />
      </div>
    </PhoneFrame>
  );
}
