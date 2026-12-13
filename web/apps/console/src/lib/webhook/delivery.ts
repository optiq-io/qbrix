import { addDays, format, isSameDay, subDays } from "date-fns";
import type { State } from "@qbrix/ui/components/state";
import type { Webhook, WebhookDelivery } from "@/lib/api/types";

const DAY_MS = 24 * 60 * 60 * 1000;
const TRAILING_LINK = /\s+https?:\/\/\S+$/;
const SLACK = "hooks.slack.com";

export type Result = { state?: State; label: string };

export function host(urlMasked: string | undefined): string {
  if (!urlMasked) return "";
  return urlMasked.replace(/^[a-z]+:\/\//i, "").replace(/\/….*$/, "");
}

/** where alerts go, as a person says it: Slack, or the host */
export function destination(urlMasked: string | undefined): string {
  const where = host(urlMasked);
  return where === SLACK ? "Slack" : where;
}

/** a moment near now: "Just now", "14:06 today", "Yesterday 16:20", "14:06 tomorrow", else "28 Nov 18:40" */
export function when(at: string | number, now: number): string {
  const time = typeof at === "number" ? at : Date.parse(at);
  // now ticks once a minute, so a moment just after it is just now too
  if (Math.abs(now - time) < 60_000) return "Just now";
  if (isSameDay(time, now)) return `${format(time, "HH:mm")} today`;
  if (isSameDay(time, subDays(now, 1))) return `Yesterday ${format(time, "HH:mm")}`;
  if (isSameDay(time, addDays(now, 1))) return `${format(time, "HH:mm")} tomorrow`;
  return format(time, "d MMM HH:mm");
}

/** a moment inside a sentence: the time alone when it was today */
function at(moment: string, now: number): string {
  return isSameDay(moment, now) ? format(moment, "HH:mm") : when(moment, now);
}

/** what a delivery carried, in one line: a test by who sent it, else its first line without the link after it */
export function carried(delivery: Pick<WebhookDelivery, "kind" | "summary" | "sent_by">): string {
  if (delivery.kind === "test") return delivery.sent_by ? `Test, sent by ${delivery.sent_by.name}` : "Test";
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

/** the line under what a delivery carried: the loops of several, or how a failing one has gone */
export function beneath(delivery: WebhookDelivery): string | undefined {
  if (delivery.loops && delivery.loops.length > 1) return delivery.loops.join(", ");
  if (delivery.status === "failing" || delivery.status === "gave_up") {
    return `${lastAnswer(delivery)} · ${delivery.attempts} ${delivery.attempts === 1 ? "try" : "tries"}`;
  }
  return undefined;
}

/** the last time a failing delivery is tried: a day after its first */
export function retriesUntil(delivery: WebhookDelivery): number | undefined {
  const first = delivery.results[0]?.at ?? delivery.created_at;
  return first ? Date.parse(first) + DAY_MS : undefined;
}

export function result(delivery: WebhookDelivery, now: number): Result {
  switch (delivery.status) {
    case "delivered":
      return delivery.attempts > 1
        ? { state: "part", label: `${answer(delivery.results[0])}, retried, ${lastAnswer(delivery)}` }
        : { state: "ok", label: lastAnswer(delivery) };
    case "failing": {
      const until = retriesUntil(delivery);
      return { state: "part", label: until ? `failing, retrying until ${when(until, now)}` : "failing, retrying" };
    }
    case "gave_up":
      return { state: "no", label: "gave up after a day" };
    case "failed":
      return { state: "no", label: `failed, ${lastAnswer(delivery)}` };
    case "pending":
      return { label: "sending" };
  }
}

export type TestAnswer = { delivered: boolean; text: string; note?: string };

/** a test's answer, said where the status line was. a test is sent once */
export function testAnswer(delivery: WebhookDelivery, urlMasked: string | undefined): TestAnswer {
  const where = host(urlMasked);
  const tried = delivery.results[delivery.results.length - 1];
  const code = tried?.status_code;
  if (delivery.status === "delivered") return { delivered: true, text: `Delivered: ${where} answered ${code}.` };
  const said = code != null ? `${where} answered ${code}` : (tried?.error ?? "no answer");
  const removed =
    where === SLACK && code === 404
      ? "Slack answers 404 when the webhook was removed on its side. Add a new one in Slack and change the URL here. "
      : "";
  return { delivered: false, text: `Not delivered: ${said}.`, note: `${removed}A test isn't retried.` };
}

export type Status = { state?: State; text: string; detail: string };

export function status(found: Webhook, now: number): Status {
  const where = host(found.url_masked);
  const failing = found.deliveries.find((delivery) => delivery.kind === "alert" && delivery.status !== "pending");
  if (failing && (failing.status === "failing" || failing.status === "gave_up")) {
    const tried = failing.results[failing.results.length - 1];
    const answered =
      tried?.status_code != null ? `it answered ${tried.status_code}` : `it didn't answer (${answer(tried)})`;
    const moment = tried ? ` at ${at(tried.at, now)}` : "";
    const next = failing.status === "failing" ? "qbrix keeps trying each alert for a day" : "qbrix gave up after a day";
    return {
      state: failing.status === "failing" ? "part" : "no",
      text: `Alerts aren't reaching ${where}`,
      detail: `${answered}${moment}; ${next}`,
    };
  }
  const delivered = found.deliveries.find((delivery) => delivery.delivered_at);
  return delivered?.delivered_at
    ? {
        state: "ok",
        text: `Sending to ${where}`,
        detail: `last delivery ${when(delivered.delivered_at, now)}, ${lastAnswer(delivered)}`,
      }
    : { text: `Sending to ${where}`, detail: "nothing delivered yet" };
}
