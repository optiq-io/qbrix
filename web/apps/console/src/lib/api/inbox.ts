import { apiFetch } from "./client";
import type { Inbox } from "./types";

export const inbox = {
  async get(): Promise<Inbox> {
    return apiFetch<Inbox>("/v1/inbox");
  },
};
