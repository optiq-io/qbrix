import type { ChangeEntry, Loop } from "@/lib/api/types";
import type { LoopStatus } from "@/lib/header/status";
import { RecentHistory } from "./history";
import { TitleLine } from "./title-line";

export function HistoryTab({
  loop,
  status,
  changes,
  now,
}: {
  loop: Loop;
  status: LoopStatus;
  changes: ChangeEntry[];
  now: number;
}) {
  return (
    <div className="flex flex-col gap-6">
      <TitleLine loop={loop} />
      <RecentHistory changes={changes} cycle={loop.cycle} status={status} selected={null} now={now} heading={false} />
    </div>
  );
}
