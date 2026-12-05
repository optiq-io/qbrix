import { apiFetch } from "./client";
import type { GitHub, GitHubConnect, GitHubDisconnected } from "./types";

export const github = {
  async get(): Promise<GitHub> {
    return apiFetch<GitHub>("/v1/github");
  },

  async connect(organisation?: string): Promise<GitHubConnect> {
    return apiFetch<GitHubConnect>("/v1/github/connect", {
      method: "POST",
      body: JSON.stringify(organisation ? { organisation } : {}),
    });
  },

  async disconnect(): Promise<GitHubDisconnected> {
    return apiFetch<GitHubDisconnected>("/v1/github", { method: "DELETE" });
  },
};
