import { apiFetch } from "./client";
import type { WeekSummary } from "./types";

export const summary = {
  async week(): Promise<WeekSummary> {
    return apiFetch<WeekSummary>("/v1/summary");
  },
};
