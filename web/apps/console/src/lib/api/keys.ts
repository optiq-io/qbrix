import { apiFetch } from "./client";
import type { Key, MintedKey } from "./types";

export type KeyLabels = Pick<Key, "app" | "environment">;

export const keys = {
  async list(): Promise<Key[]> {
    return (await apiFetch<{ keys: Key[] }>("/v1/keys")).keys;
  },

  async create(labels: KeyLabels): Promise<MintedKey> {
    return apiFetch<MintedKey>("/v1/keys", { method: "POST", body: JSON.stringify(labels) });
  },

  async rename(id: string, labels: KeyLabels): Promise<Key> {
    return apiFetch<Key>(`/v1/keys/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(labels) });
  },

  async rotate(id: string): Promise<MintedKey> {
    return apiFetch<MintedKey>(`/v1/keys/${encodeURIComponent(id)}/rotate`, { method: "POST" });
  },

  async revoke(id: string): Promise<void> {
    await apiFetch<void>(`/v1/keys/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
};
