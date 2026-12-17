"use client";

import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Button } from "@qbrix/ui/components/button";
import { AskYourAgent } from "@qbrix/ui/components/empty";
import { List } from "@qbrix/ui/components/list";
import { ObjectPage } from "@qbrix/ui/components/object-page";
import { OrbWord } from "@qbrix/ui/components/orb";
import { useFrozen } from "@qbrix/ui/components/offline";
import { CouldntLoad } from "@qbrix/ui/components/page-error";
import { Header } from "@/components/header/header";
import { routes } from "@/config/routes";
import { loops as loopsApi } from "@/lib/api/loops";
import { usePageReady } from "@/lib/api/page-ready";
import { queryKeys } from "@/lib/api/query-keys";
import { alerts as alertsApi } from "@/lib/api/alerts";
import { inbox as inboxApi } from "@/lib/api/inbox";
import { summary as summaryApi } from "@/lib/api/summary";
import { ApiError, type Alert, type ChangeEntry, type LoopListItem, type LoopMilestone, type WeekSummary } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/context";
import { facts } from "@/lib/header/fact";
import { eyebrow, statusRow } from "@/lib/header/status";
import { waitingChanges } from "@/lib/inbox/item";
import { happened } from "@/lib/loop/happened";
import {
  alertCount,
  alertLines,
  orderLoops,
  pausesByLoop,
  searchLoops,
  workspaceCounters,
  workspaceCounts,
  workspaceEvents,
  workspaceFacts,
} from "@/lib/loop/list";
import { GET_STARTED } from "@/lib/loop/new-loop";
import { Happened } from "./happened";
import { LoopsLoading } from "./loading";
import { loopColumns } from "./loop-row";
import { NewLoopLink, NoLoops } from "./no-loops";

const LIST_POLL_MS = 10_000;
const CHANGES_POLL_MS = 30_000;
const CLOCK_MS = 10_000;
const SUMMARY_POLL_MS = 60_000;
// open alerts and the week's recoveries across the workspace
const ALERT_PARAMS = { limit: 200 };

export function LoopsPage() {
  const list = useInfiniteQuery({
    queryKey: queryKeys.loops.list,
    queryFn: ({ pageParam }) => loopsApi.list(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    refetchInterval: LIST_POLL_MS,
    staleTime: LIST_POLL_MS / 2,
  });
  const changes = useQuery({
    queryKey: queryKeys.loops.workspaceChanges,
    queryFn: loopsApi.workspaceChanges,
    refetchInterval: CHANGES_POLL_MS,
    staleTime: CHANGES_POLL_MS / 2,
  });
  const pauseEntries = useQuery({
    queryKey: queryKeys.loops.pauses,
    queryFn: loopsApi.pauses,
    refetchInterval: CHANGES_POLL_MS,
    staleTime: CHANGES_POLL_MS / 2,
  });
  const recentAlerts = useQuery({
    queryKey: queryKeys.alerts.list(ALERT_PARAMS),
    queryFn: () => alertsApi.list(ALERT_PARAMS),
    refetchInterval: LIST_POLL_MS,
    staleTime: LIST_POLL_MS / 2,
  });

  const asking = useQuery({
    queryKey: queryKeys.inbox.all,
    queryFn: () => inboxApi.get(),
    refetchInterval: CHANGES_POLL_MS,
    staleTime: 0,
  });
  const milestones = useQuery({
    queryKey: queryKeys.loops.workspaceMilestones,
    queryFn: loopsApi.workspaceMilestones,
    refetchInterval: CHANGES_POLL_MS,
    staleTime: CHANGES_POLL_MS / 2,
  });
  const week = useQuery({
    queryKey: queryKeys.summary,
    queryFn: summaryApi.week,
    refetchInterval: SUMMARY_POLL_MS,
    staleTime: SUMMARY_POLL_MS / 2,
  });

  const ready = usePageReady([list, changes, pauseEntries, recentAlerts, asking, milestones, week]);
  const loaded = useMemo(() => list.data?.pages.flatMap((page) => page.loops) ?? [], [list.data]);

  const failed = [list, changes, pauseEntries].find((query) => query.isError && !query.data);
  if (failed) {
    return (
      <CouldntLoad
        requestId={failed.error instanceof ApiError ? failed.error.requestId : undefined}
        onRetry={() => {
          list.refetch();
          changes.refetch();
          pauseEntries.refetch();
        }}
        home={{ href: routes.inbox, label: "Go to inbox" }}
      />
    );
  }

  if (!ready) return <LoopsLoading />;

  return (
    <LoopsFrame
      loaded={loaded}
      more={list.hasNextPage}
      loadingMore={list.isFetchingNextPage}
      onLoadMore={() => list.fetchNextPage()}
      recent={changes.data ?? []}
      pauseEntries={pauseEntries.data ?? []}
      alerts={recentAlerts.data ?? []}
      asks={asking.data ? waitingChanges(asking.data) : []}
      milestones={milestones.data ?? []}
      summary={week.data}
    />
  );
}

function LoopsFrame({
  loaded,
  more,
  loadingMore,
  onLoadMore,
  recent,
  pauseEntries,
  alerts,
  asks,
  milestones,
  summary,
}: {
  loaded: LoopListItem[];
  more: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  recent: ChangeEntry[];
  pauseEntries: ChangeEntry[];
  alerts: Alert[];
  asks: ChangeEntry[];
  milestones: LoopMilestone[];
  summary: WeekSummary | undefined;
}) {
  const { user } = useAuth();
  const frozen = useFrozen();
  const [query, setQuery] = useState("");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);

  const viewer = user?.role === "viewer";
  const canEdit = !viewer && !frozen;

  const pauses = useMemo(() => pausesByLoop(loaded, pauseEntries), [loaded, pauseEntries]);
  const counts = useMemo(() => workspaceCounts(loaded), [loaded]);
  const waiting = useMemo(() => new Set(asks.map((entry) => entry.target.id)), [asks]);
  const asksByLoop = useMemo(() => new Map(asks.map((entry) => [entry.target.id, entry])), [asks]);
  const events = useMemo(
    () => workspaceEvents({ recent, alerts, asks, milestones }, now),
    [recent, alerts, asks, milestones, now],
  );
  const feed = useMemo(
    () => happened({ recent, alerts, asks, milestones }, user ?? null, now),
    [recent, alerts, asks, milestones, user, now],
  );
  const shown = useMemo(() => searchLoops(orderLoops(loaded, waiting), query), [loaded, waiting, query]);
  const lines = useMemo(() => alertLines(alerts), [alerts]);
  const columns = useMemo(
    () => loopColumns({ alertLines: lines, asks: asksByLoop, summary, now }),
    [lines, asksByLoop, summary, now],
  );
  const pausedByQbrix = [...pauses.values()].filter((pause) => pause.byQbrix).length;

  const openAlerts = alertCount(loaded);
  const row = statusRow({
    kind: "workspace",
    loops: loaded.length,
    live: counts.learning + counts.warmingUp,
    alerts: openAlerts,
    asks: asks.length,
  });
  const none = loaded.length === 0;

  return (
    <ObjectPage
      crumbs={[{ label: "Loops" }]}
      actions={<NewLoopLink />}
      canEdit={canEdit}
      viewOnly={viewer ? "Ask an admin or a member to change loops" : undefined}
      rail={
        none ? (
          <AskYourAgent label="Ask your agent · to get started" prompts={GET_STARTED} className="mt-auto" />
        ) : (
          <>
            {row.orb === "breathing" && (
              <OrbWord line="Nothing needs you.">
                If something&apos;s off, qbrix tells you here, in your inbox and through the webhook.
              </OrbWord>
            )}
            <Happened items={feed} canEdit={canEdit} now={now} />
          </>
        )
      }
      bodyClassName="relative isolate"
    >
      <div className="flex flex-col gap-10">
        <Header
          row={row}
          eyebrow={eyebrow(row, workspaceCounters(loaded, more))}
          events={events}
          facts={facts(row, workspaceFacts(counts, pausedByQbrix))}
          needsOnly
        />
        {none ? (
          <NoLoops canEdit={canEdit} />
        ) : (
          <div className="flex flex-col gap-4">
            <List
              items={shown}
              rowKey={(loop) => loop.id}
              columns={columns}
              rowLabel={(loop) => loop.name}
              href={(loop) => routes.loop(loop.key)}
              controls={
                <label className="relative block w-64 max-w-full">
                  <Search
                    size={13}
                    aria-hidden
                    className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-n-text-3"
                  />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search by name or key"
                    aria-label="Search loops by name or key"
                    className="n-meta h-7 w-full rounded-n-control border border-n-line bg-transparent pl-7 pr-2 text-n-text-1 placeholder:text-n-text-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-n-ink"
                  />
                </label>
              }
              empty={<p className="n-body text-n-text-2">No loaded loop matches &ldquo;{query.trim()}&rdquo;.</p>}
            />
            {more && (
              <div>
                <Button variant="secondary" size="sm" disabled={loadingMore} onClick={onLoadMore}>
                  Load more
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </ObjectPage>
  );
}
