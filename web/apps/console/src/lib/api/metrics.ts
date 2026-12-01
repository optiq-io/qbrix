import { apiFetch } from "./client";
import type { CreateMetricBody, Metric, MetricDetail, MetricUpdateBody, MetricUpdated } from "./types";

const path = (ref: string) => `/v1/metrics/${encodeURIComponent(ref)}`;

export const metrics = {
  async list(): Promise<Metric[]> {
    const { metrics: listed } = await apiFetch<{ metrics: Metric[] }>("/v1/metrics");
    return listed;
  },

  /** a new metric comes back without `loops`, because nothing can use it yet */
  async create(body: CreateMetricBody): Promise<Metric> {
    const created = await apiFetch<Omit<Metric, "loops">>("/v1/metrics", {
      method: "POST",
      body: JSON.stringify(body),
    });
    return { ...created, loops: [] };
  },

  async get(ref: string): Promise<MetricDetail> {
    return apiFetch<MetricDetail>(path(ref));
  },

  async update(ref: string, body: MetricUpdateBody): Promise<MetricUpdated> {
    return apiFetch<MetricUpdated>(path(ref), { method: "PATCH", body: JSON.stringify(body) });
  },

  async remove(ref: string, reason?: string): Promise<void> {
    await apiFetch<void>(path(ref), { method: "DELETE", body: JSON.stringify({ reason: reason || undefined }) });
  },
};
