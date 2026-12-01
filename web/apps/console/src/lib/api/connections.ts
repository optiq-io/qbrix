import { apiFetch } from "./client";
import type {
  AutonomyLevel,
  Connection,
  ConnectionDecision,
  ConnectionLevel,
  ConnectionLevelsResult,
  ConnectionRequest,
} from "./types";

function path(id: string): string {
  return `/v1/connections/${encodeURIComponent(id)}`;
}

export const connections = {
  /** an admin gets every connection in the workspace; anyone else their own */
  async list(): Promise<Connection[]> {
    return (await apiFetch<{ connections: Connection[] }>("/v1/connections")).connections;
  },

  async getRequest(id: string): Promise<ConnectionRequest> {
    return apiFetch<ConnectionRequest>(`/v1/connections/requests/${encodeURIComponent(id)}`);
  },

  async decide(id: string, approve: boolean): Promise<ConnectionDecision> {
    return apiFetch<ConnectionDecision>(`/v1/connections/requests/${encodeURIComponent(id)}`, {
      method: "POST",
      body: JSON.stringify({ approve }),
    });
  },

  async revoke(id: string): Promise<void> {
    await apiFetch<void>(path(id), { method: "DELETE" });
  },

  async levels(id: string): Promise<ConnectionLevel[]> {
    return (await apiFetch<{ levels: ConnectionLevel[] }>(`${path(id)}/levels`)).levels;
  },

  async setLevels(
    id: string,
    body: { levels: Record<string, AutonomyLevel> } | { defaults: true },
  ): Promise<ConnectionLevelsResult> {
    return apiFetch<ConnectionLevelsResult>(`${path(id)}/levels`, { method: "PUT", body: JSON.stringify(body) });
  },
};
