"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@qbrix/ui/components/button";
import { AskYourAgent, Code } from "@qbrix/ui/components/empty";
import { List } from "@qbrix/ui/components/list";
import { ObjectPage, RailSection } from "@qbrix/ui/components/object-page";
import { useFrozen } from "@qbrix/ui/components/offline";
import { CouldntLoad } from "@qbrix/ui/components/page-error";
import { Header } from "@/components/header/header";
import { routes } from "@/config/routes";
import { metricsStoppedSince } from "@/lib/alert/alert";
import { alerts as alertsApi } from "@/lib/api/alerts";
import { metrics as metricsApi } from "@/lib/api/metrics";
import { usePageReady } from "@/lib/api/page-ready";
import { queryKeys } from "@/lib/api/query-keys";
import { ApiError, type Alert, type Metric } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/context";
import { facts } from "@/lib/header/fact";
import { eyebrow, statusRow } from "@/lib/header/status";
import { metricsCounters, metricsFacts } from "@/lib/metric/list";
import { CREATE_METRIC } from "@/lib/metric/new-metric";
import { MetricsLoading } from "./loading";
import { MetricFields, useMetricForm } from "./metric-form";
import { metricColumns } from "./metric-row";

const LIST_POLL_MS = 10_000;
const CLOCK_MS = 10_000;
const OPEN_ALERTS = { open: true, limit: 200 };

export function MetricsPage() {
  const list = useQuery({
    queryKey: queryKeys.metrics.list,
    queryFn: metricsApi.list,
    refetchInterval: LIST_POLL_MS,
    staleTime: LIST_POLL_MS / 2,
  });
  const openAlerts = useQuery({
    queryKey: queryKeys.alerts.list(OPEN_ALERTS),
    queryFn: () => alertsApi.list(OPEN_ALERTS),
    refetchInterval: LIST_POLL_MS,
    staleTime: LIST_POLL_MS / 2,
  });
  const ready = usePageReady([list, openAlerts]);

  if (list.isError && !list.data) {
    return (
      <CouldntLoad
        requestId={list.error instanceof ApiError ? list.error.requestId : undefined}
        onRetry={() => list.refetch()}
        home={{ href: routes.home, label: "Go to loops" }}
      />
    );
  }

  if (!ready || !list.data) return <MetricsLoading />;

  return <MetricsFrame metrics={list.data} alerts={openAlerts.data ?? []} updatedAt={list.dataUpdatedAt} />;
}

function MetricsFrame({ metrics, alerts, updatedAt }: { metrics: Metric[]; alerts: Alert[]; updatedAt: number }) {
  const { user } = useAuth();
  const frozen = useFrozen();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);

  const viewer = user?.role === "viewer";
  const canEdit = !viewer && !frozen;
  const stoppedSince = useMemo(() => metricsStoppedSince(metrics, alerts), [metrics, alerts]);
  const columns = useMemo(() => metricColumns(stoppedSince, now), [stoppedSince, now]);
  const row = statusRow({ kind: "metrics", count: metrics.length, alerts: stoppedSince.size });
  const none = metrics.length === 0;

  return (
    <ObjectPage
      crumbs={[{ label: "Metrics" }]}
      canEdit={canEdit}
      viewOnly={viewer ? "Ask an admin or a member to add metrics" : undefined}
      rail={
        <>
          {none && <AskYourAgent prompts={[CREATE_METRIC]} />}
          {canEdit && <NewMetric />}
        </>
      }
    >
      <div className="flex flex-col gap-10">
        <Header
          row={row}
          eyebrow={eyebrow(row, metricsCounters(metrics, updatedAt, now))}
          facts={facts(row, metricsFacts(metrics))}
        />
        {none ? (
          <HowItArrives />
        ) : (
          <div className="flex flex-col gap-3">
            <List
              items={metrics}
              rowKey={(metric) => metric.id}
              columns={columns}
              rowLabel={(metric) => metric.name}
              align="start"
            />
            <p className="n-meta text-n-text-3">A metric can serve several loops; one event then counts for each of them.</p>
          </div>
        )}
      </div>
    </ObjectPage>
  );
}

function NewMetric() {
  const form = useMetricForm(() => {});
  return (
    <RailSection title="New metric">
      <MetricFields form={form} />
      <div className="flex items-center gap-2">
        <Button size="sm" disabled={form.pending} onClick={form.submit}>
          {form.pending ? "Creating" : "Create metric"}
        </Button>
        <Button size="sm" variant="quiet" disabled={form.pending} onClick={form.reset}>
          Cancel
        </Button>
      </div>
    </RailSection>
  );
}

function HowItArrives() {
  return (
    <section className="flex max-w-[620px] flex-col gap-3">
      <h2 className="n-meta font-medium text-n-text-3">How it arrives</h2>
      <p className="n-body text-n-text-2">
        Once it exists, your code sends it with track, and qbrix credits the decisions that led to it:
      </p>
      <Code>track(&quot;checkout_completed&quot;, 1)</Code>
    </section>
  );
}
