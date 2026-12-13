import { format } from "date-fns";
import { ActorMark, LoopRef, actorName } from "@qbrix/ui/components/entity";
import type { ListColumn } from "@qbrix/ui/components/list";
import { StateBadge, StateDot } from "@qbrix/ui/components/state";
import type { ChangeEntry, LoopListItem, WeekSummary } from "@/lib/api/types";
import { actorOf } from "@/lib/loop/event";
import { weekShare, type WeekShare } from "@/lib/loop/happened";
import { latestEvent, listStatus, rowTime, shareSegments, toListActor } from "@/lib/loop/list";
import { ShareBar } from "./share-bar";

function Subject({
  loop,
  alertLine,
  ask,
}: {
  loop: LoopListItem;
  alertLine: string | undefined;
  ask: ChangeEntry | undefined;
}) {
  const status = listStatus(loop);
  const needsALook = loop.alerts.length > 0;
  const waiting = !needsALook && ask !== undefined;
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-5 w-[15px] shrink-0 items-center justify-center">
        {status === "paused" || needsALook ? (
          <StateDot state="part" />
        ) : status === "draft" ? (
          <span aria-hidden className="size-1.5 rounded-full bg-n-line" />
        ) : (
          <StateDot state="ok" />
        )}
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="n-body flex min-w-0 items-center gap-2">
          <LoopRef name={loop.name} className="truncate" />
          {status === "paused" && <StateBadge state="part">Paused</StateBadge>}
          {needsALook && status !== "paused" && (
            <StateBadge state="part" className="whitespace-nowrap">
              Needs a look
            </StateBadge>
          )}
          {waiting && (
            <StateBadge state="new" className="whitespace-nowrap">
              Waiting on you
            </StateBadge>
          )}
          {status === "draft" && <StateBadge>Draft</StateBadge>}
          {status === "warming_up" && <StateBadge>Warming up</StateBadge>}
        </span>
        {alertLine ? (
          <span className="n-body truncate text-n-text-2">{alertLine}</span>
        ) : waiting ? (
          <span className="n-body truncate text-n-text-2">{actorName(actorOf(ask))} proposed a change.</span>
        ) : (
          loop.latest_change && <span className="n-body truncate text-n-text-2">{latestEvent(loop.latest_change)}</span>
        )}
      </div>
    </div>
  );
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

function ThisWeek({ share }: { share: WeekShare | null }) {
  if (!share) return <span className="n-label font-normal text-n-text-3">—</span>;
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="n-label truncate font-normal text-n-text-3">share, {format(share.since, "EEE")} → now</span>
      <span className="n-body font-medium tabular-nums text-n-text-1">
        {percent(share.then)} → {percent(share.now)}
      </span>
    </div>
  );
}

function LastChange({ loop, now }: { loop: LoopListItem; now: number }) {
  const change = loop.latest_change;
  if (!change) return <span className="n-label font-normal text-n-text-3">—</span>;
  const actor = toListActor(change);
  return (
    <div className="flex items-center gap-2">
      <ActorMark actor={actor} size={20} />
      <div className="flex min-w-0 flex-col">
        <span className="n-meta truncate text-n-text-1">{actorName(actor)}</span>
        <span className="n-label font-normal text-n-text-3">{rowTime(change.at, now)}</span>
      </div>
    </div>
  );
}

export function loopColumns({
  alertLines,
  asks,
  summary,
  now,
}: {
  alertLines: Map<string, string>;
  asks: Map<string, ChangeEntry>;
  summary: WeekSummary | undefined;
  now: number;
}): ListColumn<LoopListItem>[] {
  return [
    {
      key: "loop",
      label: "Loop",
      render: (loop) => <Subject loop={loop} alertLine={alertLines.get(loop.id)} ask={asks.get(loop.id)} />,
    },
    {
      key: "share",
      label: "Share now",
      width: "150px",
      render: (loop) => <ShareBar segments={shareSegments(loop)} frozen={loop.state === "paused"} />,
    },
    {
      key: "week",
      label: "This week",
      width: "140px",
      render: (loop) => <ThisWeek share={weekShare(loop, summary)} />,
    },
    { key: "last", label: "Latest change", width: "110px", render: (loop) => <LastChange loop={loop} now={now} /> },
  ];
}
