import { apiFetch } from "./client";
import type { Alert, AlertList } from "./types";

export const alerts = {
  /** newest first, open or ended */
  async list({ loop, open, limit }: { loop?: string; open?: boolean; limit?: number } = {}): Promise<Alert[]> {
    const params = new URLSearchParams();
    if (loop) params.set("loop", loop);
    if (open !== undefined) params.set("open", String(open));
    if (limit) params.set("limit", String(limit));
    const query = params.toString();
    const found = await apiFetch<AlertList>(`/v1/alerts${query ? `?${query}` : ""}`);
    return found.alerts;
  },
};
