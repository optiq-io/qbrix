import { format, isSameDay } from "date-fns";
import type { State } from "@qbrix/ui/next/state";
import type { Webhook, WebhookDelivery } from "@/lib/api/types";

const DAY_MS = 24 * 60 * 60 * 1000;
const TRAILING_LINK = /\s+https?:\/\/\S+$/;

export type Result = { state?: State; label: string };

export function host(urlMasked: string | undefined): string {
  if (!urlMasked) return "";
  return urlMasked.replace(/^[a-z]+:\/\//i, "").replace(/\/….*$/, "");
}

export function clock(at: string | number, now: number): string {
  return isSameDay(at, now) ? format(at, "HH:mm") : format(at, "d MMM HH:mm");
}

/** what a delivery carried, in one line: its first, without the link Slack shows after it */
export function carried(delivery: Pick<WebhookDelivery, "summary">): string {
  const [first = ""] = delivery.summary.split("\n");
  return first.replace(TRAILING_LINK, "");
}

function answer(result: WebhookDelivery["results"][number] | undefined): string {
  if (!result) return "no answer";
  return result.status_code != null ? String(result.status_code) : (result.error ?? "no answer");
}

function lastAnswer(delivery: WebhookDelivery): string {
  return answer(delivery.results[delivery.results.length - 1]);
}

/** the last time a failing delivery is tried: a day after its first */
export function retriesUntil(delivery: WebhookDelivery): number | undefined {
  const first = delivery.results[0]?.at ?? delivery.created_at;
  return first ? Date.parse(first) + DAY_MS : undefined;
}

export function result(delivery: WebhookDelivery, now: number): Result {
  switch (delivery.status) {
    case "delivered":
      return {
        state: "ok",
        label:
          delivery.attempts > 1 ? `${answer(delivery.results[0])}, retried, ${lastAnswer(delivery)}` : lastAnswer(delivery),
      };
    case "failing": {
      const until = retriesUntil(delivery);
      return { state: "part", label: until ? `failing, retrying until ${clock(until, now)}` : "failing, retrying" };
    }
    case "gave_up":
      return { state: "no", label: `gave up after a day · ${lastAnswer(delivery)}` };
    case "failed":
      return { state: "no", label: `failed · ${lastAnswer(delivery)}` };
    case "pending":
      return { label: "sending" };
  }
}

export function testAnswer(delivery: WebhookDelivery): Result {
  return delivery.status === "delivered"
    ? { state: "ok", label: `Delivered · ${lastAnswer(delivery)}` }
    : { state: "no", label: `Didn't arrive · ${lastAnswer(delivery)}` };
}

export type Status = { state: State; text: string; detail?: string };

export function status(found: Webhook, now: number): Status {
  const where = host(found.url_masked);
  const failing = found.deliveries.find((delivery) => delivery.kind === "alert" && delivery.status !== "pending");
  if (failing && (failing.status === "failing" || failing.status === "gave_up")) {
    const tried = failing.results[failing.results.length - 1];
    const answered =
      tried?.status_code != null ? `it answered ${tried.status_code}` : `it didn't answer (${answer(tried)})`;
    const at = tried ? ` at ${clock(tried.at, now)}` : "";
    const until = retriesUntil(failing);
    const next =
      failing.status === "failing" && until ? `; qbrix keeps trying until ${clock(until, now)}` : "; qbrix stopped trying";
    return { state: failing.status === "failing" ? "part" : "no", text: `Alerts aren't reaching ${where}`, detail: `${answered}${at}${next}` };
  }
  const delivered = found.deliveries.find((delivery) => delivery.delivered_at);
  return {
    state: "ok",
    text: `Sending to ${where}`,
    detail: delivered?.delivered_at ? `last delivered ${clock(delivered.delivered_at, now)}` : "nothing sent yet",
  };
}
