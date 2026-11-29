import { apiFetch } from "./client";
import type {
  ChangeEntry,
  CycleStartBody,
  CreateLoopBody,
  Loop,
  LoopCycleDetail,
  LoopListPage,
  LoopMilestone,
  LoopResults,
  LoopServing,
  ResultsRange,
} from "./types";

export const LOOP_CHANGES = 50;
const RECENT_CHANGES = LOOP_CHANGES;
const LIST_PAGE = 200;
const PAUSES = 200;

function path(key: string) {
  return `/v1/loops/${encodeURIComponent(key)}`;
}

async function readChanges(params: URLSearchParams): Promise<ChangeEntry[]> {
  const { changes } = await apiFetch<{ changes: ChangeEntry[] }>(`/v1/changes?${params}`);
  return changes;
}

export const loops = {
  async list(cursor?: string): Promise<LoopListPage> {
    const params = new URLSearchParams({ limit: String(LIST_PAGE) });
    if (cursor) params.set("cursor", cursor);
    return apiFetch<LoopListPage>(`/v1/loops?${params}`);
  },

  async workspaceChanges(): Promise<ChangeEntry[]> {
    return readChanges(new URLSearchParams({ limit: String(RECENT_CHANGES) }));
  },

  /** unfolded, because a loop's newest pause says who paused it */
  async pauses(): Promise<ChangeEntry[]> {
    return readChanges(new URLSearchParams({ kind: "loop.pause", fold: "false", limit: String(PAUSES) }));
  },

  async get(key: string): Promise<Loop> {
    return apiFetch<Loop>(path(key));
  },

  async create(body: CreateLoopBody): Promise<Loop> {
    return apiFetch<Loop>("/v1/loops", { method: "POST", body: JSON.stringify(body) });
  },

  async launch(key: string): Promise<Loop> {
    return apiFetch<Loop>(`${path(key)}/launch`, { method: "POST" });
  },

  async delete(key: string): Promise<void> {
    await apiFetch<void>(path(key), { method: "DELETE" });
  },

  async resume(key: string, reason?: string): Promise<LoopServing> {
    return apiFetch<LoopServing>(`${path(key)}/resume`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },

  /** newest first */
  async cycles(key: string): Promise<LoopCycleDetail[]> {
    const { cycles } = await apiFetch<{ cycles: LoopCycleDetail[] }>(`${path(key)}/cycles`);
    return cycles;
  },

  async startCycle(key: string, body: CycleStartBody): Promise<LoopServing> {
    return apiFetch<LoopServing>(`${path(key)}/cycles`, { method: "POST", body: JSON.stringify(body) });
  },

  async resetCycle(key: string, reason?: string): Promise<LoopServing> {
    return apiFetch<LoopServing>(`${path(key)}/cycles/reset`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },

  /** the current cycle unless a cycle's number is given */
  async results(key: string, range: ResultsRange, cycle?: number): Promise<LoopResults> {
    const params = new URLSearchParams({ range });
    if (cycle !== undefined) params.set("cycle", String(cycle));
    return apiFetch<LoopResults>(`${path(key)}/results?${params}`);
  },

  async changes(key: string): Promise<ChangeEntry[]> {
    return readChanges(new URLSearchParams({ loop: key, limit: String(RECENT_CHANGES) }));
  },

  /** one row per change: a fold can span two cycles */
  async unfoldedChanges(key: string): Promise<ChangeEntry[]> {
    return readChanges(new URLSearchParams({ loop: key, fold: "false", limit: String(RECENT_CHANGES) }));
  },

  async milestones(key: string): Promise<LoopMilestone[]> {
    const params = new URLSearchParams({ loop: key, limit: String(RECENT_CHANGES) });
    const { milestones } = await apiFetch<{ milestones: LoopMilestone[] }>(`/v1/milestones?${params}`);
    return milestones;
  },
};
