import { apiFetch } from "./client";
import type { Webhook, WebhookDelivery } from "./types";

export const webhook = {
  async get(): Promise<Webhook> {
    return apiFetch<Webhook>("/v1/webhook");
  },

  async reveal(): Promise<string> {
    return (await apiFetch<Webhook>("/v1/webhook?reveal=true")).url ?? "";
  },

  /** the first time, the answer carries the signing secret; replacing the address keeps it */
  async put(url: string): Promise<Webhook> {
    return apiFetch<Webhook>("/v1/webhook", { method: "PUT", body: JSON.stringify({ url }) });
  },

  async regenerate(): Promise<Webhook> {
    return apiFetch<Webhook>("/v1/webhook/secret", { method: "POST" });
  },

  async test(): Promise<WebhookDelivery> {
    return apiFetch<WebhookDelivery>("/v1/webhook/test", { method: "POST" });
  },

  async remove(): Promise<void> {
    await apiFetch<void>("/v1/webhook", { method: "DELETE" });
  },
};
