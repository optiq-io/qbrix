import { withListed } from "@/lib/change/filter";
import { historyParams, type HistoryFilters } from "@/lib/loop/history";
import { apiFetch } from "./client";
import type {
  ChangeEntry,
  CycleStartBody,
  CreateLoopBody,
  HistoryCounts,
  Loop,
  LoopContextRead,
  LoopCycleDetail,
  LoopEdited,
  LoopEditsBody,
  LoopEditsPlan,
  LoopHistoryPage,
  LoopListPage,
  LoopMilestone,
  LoopPreview,
  LoopPreviewBody,
  LoopResults,
  LoopServing,
  MentionEntry,
  ResultsRange,
} from "./types";

export const LOOP_CHANGES = 50;
const RECENT_CHANGES = LOOP_CHANGES;
const LIST_PAGE = 200;
const HISTORY_PAGE = 50;
const PAUSES = 200;
const RECENT_MENTIONS = 10;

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

  async any(): Promise<boolean> {
    const page = await apiFetch<LoopListPage>("/v1/loops?limit=1");
    return page.loops.length > 0;
  },

  async workspaceMilestones(): Promise<LoopMilestone[]> {
    const { milestones } = await apiFetch<{ milestones: LoopMilestone[] }>(`/v1/milestones?limit=${RECENT_CHANGES}`);
    return milestones;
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

  async pause(key: string, reason?: string): Promise<LoopServing> {
    return apiFetch<LoopServing>(`${path(key)}/pause`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },

  async commit(key: string, option: string, reason?: string): Promise<LoopServing> {
    return apiFetch<LoopServing>(`${path(key)}/commit`, {
      method: "POST",
      body: JSON.stringify({ option, reason }),
    });
  },

  async reopen(key: string, reason?: string): Promise<LoopServing> {
    return apiFetch<LoopServing>(`${path(key)}/reopen`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },

  async retire(key: string, reason?: string): Promise<LoopServing> {
    return apiFetch<LoopServing>(`${path(key)}/retire`, {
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

  /** edits staged across a loop's tabs, applied together */
  async edits(key: string, body: LoopEditsBody): Promise<LoopEdited> {
    return apiFetch<LoopEdited>(`${path(key)}/edits`, { method: "POST", body: JSON.stringify(body) });
  },

  /** what applying these edits would do; refuses what the apply would refuse */
  async checkEdits(key: string, body: LoopEditsBody): Promise<LoopEditsPlan> {
    return apiFetch<LoopEditsPlan>(`${path(key)}/edits/check`, { method: "POST", body: JSON.stringify(body) });
  },

  /** what the last day's decisions carried, per declared property and for the ones sent but not declared */
  async context(key: string): Promise<LoopContextRead> {
    return apiFetch<LoopContextRead>(`${path(key)}/context`);
  },

  /** what select would answer for this unit and its properties; records nothing */
  async preview(key: string, body: LoopPreviewBody): Promise<LoopPreview> {
    return apiFetch<LoopPreview>(`${path(key)}/preview`, { method: "POST", body: JSON.stringify(body) });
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

  /** changes, notes and mentions, newest first */
  async history(key: string, filters: HistoryFilters, cursor?: string): Promise<LoopHistoryPage> {
    const params = withListed(historyParams(filters));
    params.set("limit", String(HISTORY_PAGE));
    if (cursor) params.set("cursor", cursor);
    return apiFetch<LoopHistoryPage>(`${path(key)}/history?${params}`);
  },

  /** the newest pull requests and commits that name the loop */
  async mentions(key: string): Promise<MentionEntry[]> {
    const params = historyParams({ show: "github", who: null });
    params.set("limit", String(RECENT_MENTIONS));
    const page = await apiFetch<LoopHistoryPage>(`${path(key)}/history?${params}`);
    return page.entries.filter((entry): entry is MentionEntry => entry.type === "mention");
  },

  async historyCounts(key: string, who: HistoryFilters["who"]): Promise<HistoryCounts> {
    const params = withListed(historyParams({ show: "all", who }));
    return apiFetch<HistoryCounts>(`${path(key)}/history/counts?${params}`);
  },

  async addNote(key: string, text: string): Promise<ChangeEntry> {
    return apiFetch<ChangeEntry>(`${path(key)}/notes`, { method: "POST", body: JSON.stringify({ text }) });
  },

  async milestones(key: string): Promise<LoopMilestone[]> {
    const params = new URLSearchParams({ loop: key, limit: String(RECENT_CHANGES) });
    const { milestones } = await apiFetch<{ milestones: LoopMilestone[] }>(`/v1/milestones?${params}`);
    return milestones;
  },
};
