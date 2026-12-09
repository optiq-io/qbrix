import { apiFetch } from "./client";
import type { WorkspaceStatus } from "./types";

export const runtime = {
  async status(): Promise<WorkspaceStatus> {
    return apiFetch<WorkspaceStatus>("/v1/runtime/status");
  },
};
