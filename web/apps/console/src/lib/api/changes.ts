import { filterParams, withListed, type ChangeFilters } from "@/lib/change/filter";
import { apiFetch } from "./client";
import type { ChangeCounts, ChangeEntry, ChangePage } from "./types";

const PAGE = 50;

export const changes = {
  async list(filters: ChangeFilters, cursor?: string): Promise<ChangePage> {
    const params = withListed(filterParams(filters));
    params.set("limit", String(PAGE));
    if (cursor) params.set("cursor", cursor);
    return apiFetch<ChangePage>(`/v1/changes?${params}`);
  },

  async counts(filters: ChangeFilters): Promise<ChangeCounts> {
    return apiFetch<ChangeCounts>(`/v1/changes/counts?${filterParams(filters)}`);
  },

  async get(id: string): Promise<ChangeEntry> {
    return apiFetch<ChangeEntry>(`/v1/changes/${encodeURIComponent(id)}`);
  },

  async approve(id: string, { raiseLevel = false }: { raiseLevel?: boolean } = {}): Promise<ChangeEntry> {
    return apiFetch<ChangeEntry>(`/v1/changes/${encodeURIComponent(id)}/approve`, {
      method: "POST",
      body: JSON.stringify({ raise_level: raiseLevel }),
    });
  },

  async decline(id: string, reason?: string): Promise<ChangeEntry> {
    return apiFetch<ChangeEntry>(`/v1/changes/${encodeURIComponent(id)}/decline`, {
      method: "POST",
      body: JSON.stringify({ reason: reason || undefined }),
    });
  },

  async undo(id: string, reason?: string): Promise<ChangeEntry> {
    return apiFetch<ChangeEntry>(`/v1/changes/${encodeURIComponent(id)}/undo`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },
};
