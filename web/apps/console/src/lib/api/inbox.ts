import { apiFetch } from "./client";
import type { Inbox, InboxCount } from "./types";

export const inbox = {
  async get(): Promise<Inbox> {
    return apiFetch<Inbox>("/v1/inbox");
  },

  async count(): Promise<InboxCount> {
    return apiFetch<InboxCount>("/v1/inbox/count");
  },
};
