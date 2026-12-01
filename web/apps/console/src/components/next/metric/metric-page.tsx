"use client";

import { useEffect, useMemo, useState } from "react";
import { notFound, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Menu } from "@qbrix/ui/next/menu";
import { ObjectPage } from "@qbrix/ui/next/object-page";
import { useFrozen } from "@qbrix/ui/next/offline";
import { CouldntLoad } from "@qbrix/ui/next/page-error";
import { ChangePanel } from "@/components/next/change/change-panel";
import { PANEL_RAIL, PANEL_RAIL_BODY } from "@/components/next/change/loading";
import { Header } from "@/components/next/header/header";
import { usePin } from "@/components/next/shell/pinned";
import { routes } from "@/config/routes";
import { changes as changesApi } from "@/lib/api/changes";
import { metrics as metricsApi } from "@/lib/api/metrics";
import { usePageReady } from "@/lib/api/page-ready";
import { queryKeys } from "@/lib/api/query-keys";
import { ApiError, type ChangeEntry, type Metric, type MetricDetail } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/context";
import { NO_FILTERS } from "@/lib/change/filter";
import { facts } from "@/lib/header/fact";
import { eyebrow, prompts, statusRow } from "@/lib/header/status";
import { toHeaderEvent } from "@/lib/loop/event";
import { rate } from "@/lib/loop/fact";
import { metricFacts, versionEntries } from "@/lib/metric/page";
import { Arrival } from "./arrival";
import { MetricLoading } from "./loading";
import { SemanticPart, WindowPart } from "./metric-edit";
import { MetricRail } from "./metric-rail";
import { OutcomeHealth } from "./outcome-health";
import { useMetricChange } from "./use-metric-change";
import { Versions } from "./versions";

const DETAIL_POLL_MS = 30_000;
const LIST_POLL_MS = 10_000;
const CLOCK_MS = 10_000;

function isMissing(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

function retryUnlessMissing(count: number, error: unknown): boolean {
  return !isMissing(error) && count < 1;
}

export function MetricPage({ name }: { name: string }) {
  const params = useSearchParams();
  const addressed = params.get("change");

  const detail = useQuery({
    queryKey: queryKeys.metrics.detail(name),
    queryFn: () => metricsApi.get(name),
    refetchInterval: DETAIL_POLL_MS,
    staleTime: DETAIL_POLL_MS / 2,
    retry: retryUnlessMissing,
  });
  const list = useQuery({
    queryKey: queryKeys.metrics.list,
    queryFn: metricsApi.list,
    refetchInterval: LIST_POLL_MS,
    staleTime: LIST_POLL_MS / 2,
  });
  const changes = useQuery({
    queryKey: queryKeys.metrics.changes(name),
    queryFn: () => changesApi.list({ ...NO_FILTERS, metric: name }),
    enabled: detail.isSuccess,
    refetchInterval: DETAIL_POLL_MS,
    staleTime: DETAIL_POLL_MS / 2,
  });
  const ready = usePageReady([detail, list, changes]);

  if (isMissing(detail.error)) notFound();

  const failed = [detail, list, changes].find((query) => query.isError && !query.data);
  if (failed) {
    return (
      <CouldntLoad
        requestId={failed.error instanceof ApiError ? failed.error.requestId : undefined}
        onRetry={() => {
          detail.refetch();
          list.refetch();
          changes.refetch();
        }}
        home={{ href: routes.next.metrics, label: "Go to metrics" }}
      />
    );
  }

  if (!ready || !detail.data) return <MetricLoading />;

  return (
    <MetricFrame
      metric={detail.data}
      listed={list.data?.find((metric) => metric.id === detail.data.id)}
      changes={changes.data?.changes ?? []}
      addressed={addressed}
    />
  );
}

function MetricFrame({
  metric,
  listed,
  changes,
  addressed,
}: {
  metric: MetricDetail;
  listed: Metric | undefined;
  changes: ChangeEntry[];
  addressed: string | null;
}) {
  const { user } = useAuth();
  const frozen = useFrozen();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);

  const viewer = user?.role === "viewer";
  const canEdit = !viewer && !frozen;
  const loops = listed?.loops ?? [];
  const selection = useMetricChange({ metric, entries: changes, addressed });
  const pin = usePin({ kind: "metric", ref: metric.id, name: metric.name, key: metric.name, state: null });

  const { counts } = metric.health;
  const perMinute = listed?.health?.outcomes_per_minute ?? 0;
  const arriving = perMinute > 0 || Object.values(counts).some((count) => count > 0);
  const row = statusRow({ kind: "metric", arriving });
  const events = useMemo(() => changes.map((entry) => toHeaderEvent(entry)), [changes]);
  const entries = useMemo(() => versionEntries(metric, changes), [metric, changes]);
  const current = metric.versions[0]?.created_at;
  const since = current ? (now - Date.parse(current) < 60_000 ? "just now" : format(Date.parse(current), "d MMM, HH:mm")) : undefined;
  const panel = selection.entry;

  return (
    <ObjectPage
      crumbs={[{ label: "Metrics", href: routes.next.metrics }, { label: metric.name }]}
      menu={<Menu items={[pin.menuItem]} label={`More actions for ${metric.name}`} />}
      canEdit={canEdit}
      viewOnly={viewer ? "Ask an admin or a member to change this metric" : undefined}
      railClassName={panel ? PANEL_RAIL : undefined}
      railBodyClassName={panel ? PANEL_RAIL_BODY : undefined}
      rail={
        panel ? (
          <ChangePanel
            entry={panel}
            canEdit={canEdit}
            refusal={selection.refusal}
            reason={selection.reason}
            pending={selection.pending}
            foldOpen={false}
            confirming={null}
            now={now}
            onReason={selection.setReason}
            onUndo={selection.undo}
            onDismiss={selection.close}
            onOpen={selection.open}
            onExpand={() => undefined}
          />
        ) : (
          <MetricRail metric={metric} loops={loops} prompts={prompts(row, metric.name)} canEdit={canEdit} />
        )
      }
    >
      <div className="flex max-w-[860px] flex-col gap-10">
        <Header
          name={metric.name}
          row={row}
          eyebrow={eyebrow(row, { rate: rate(perMinute), version: metric.version })}
          events={events}
          facts={facts(row, metricFacts(metric))}
        />
        <SemanticPart metric={metric} loops={loops} canEdit={canEdit} />
        <WindowPart metric={metric} canEdit={canEdit} />
        <Arrival metric={metric} since={since} />
        <OutcomeHealth counts={counts} />
        <Versions entries={entries} />
      </div>
    </ObjectPage>
  );
}
