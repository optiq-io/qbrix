import { describe, expect, it } from "vitest";
import type { Webhook, WebhookDelivery } from "@/lib/api/types";
import { carried, host, result, status, testAnswer } from "./delivery";

const NOW = Date.parse("2026-12-02T15:00:00");

function delivery(overrides: Partial<WebhookDelivery>): WebhookDelivery {
  return {
    id: "d1",
    kind: "alert",
    summary: "Checkout headline stopped receiving outcomes: none in its last 1,240 decisions. https://qbrix.acme.test/loops/checkout",
    status: "delivered",
    attempts: 1,
    results: [{ at: "2026-12-02T14:07:00", status_code: 200 }],
    created_at: "2026-12-02T14:07:00",
    delivered_at: "2026-12-02T14:07:00",
    ...overrides,
  };
}

function hook(deliveries: WebhookDelivery[]): Webhook {
  return { configured: true, url_masked: "https://hooks.slack.com/…", secret_hint: "x9Qa", deliveries };
}

describe("host", () => {
  it("stops at the host", () => {
    expect(host("https://hooks.slack.com/…")).toBe("hooks.slack.com");
    expect(host("http://alerts.internal:9000")).toBe("alerts.internal:9000");
  });
});

describe("carried", () => {
  it("is the sentence without the link after it", () => {
    expect(carried(delivery({}))).toBe("Checkout headline stopped receiving outcomes: none in its last 1,240 decisions.");
  });

  it("is the first line when a message carried several alerts", () => {
    expect(carried(delivery({ summary: "3 loops need a look in Acme\nLoop 0 … https://x/loops/0" }))).toBe(
      "3 loops need a look in Acme",
    );
  });

  it("is a test as it was sent", () => {
    expect(carried(delivery({ kind: "test", summary: "Test from Ada · qbrix" }))).toBe("Test from Ada · qbrix");
  });
});

describe("result", () => {
  it("says what answered", () => {
    expect(result(delivery({}), NOW)).toEqual({ state: "ok", label: "200" });
  });

  it("says a delivery was retried before it arrived", () => {
    const retried = delivery({
      attempts: 3,
      results: [
        { at: "2026-12-02T14:07:00", status_code: 502 },
        { at: "2026-12-02T14:07:30", status_code: 502 },
        { at: "2026-12-02T14:08:30", status_code: 200 },
      ],
    });
    expect(result(retried, NOW)).toEqual({ state: "ok", label: "502, retried, 200" });
  });

  it("says until when a failing delivery is retried: a day after its first try", () => {
    const failing = delivery({
      status: "failing",
      attempts: 2,
      delivered_at: undefined,
      results: [
        { at: "2026-12-02T14:07:00", status_code: 502 },
        { at: "2026-12-02T14:07:30", status_code: 502 },
      ],
    });
    expect(result(failing, NOW)).toEqual({ state: "part", label: "failing, retrying until 3 Dec 14:07" });
  });

  it("names the error when nothing answered", () => {
    const failed = delivery({ kind: "test", status: "failed", delivered_at: undefined, results: [{ at: "2026-12-02T14:07:00", error: "timed out" }] });
    expect(result(failed, NOW)).toEqual({ state: "no", label: "failed · timed out" });
    expect(testAnswer(failed)).toEqual({ state: "no", label: "Didn't arrive · timed out" });
  });
});

describe("status", () => {
  it("is where alerts go, and when one last arrived", () => {
    expect(status(hook([delivery({})]), NOW)).toEqual({
      state: "ok",
      text: "Sending to hooks.slack.com",
      detail: "last delivered 14:07",
    });
    expect(status(hook([]), NOW).detail).toBe("nothing sent yet");
  });

  it("says alerts aren't arriving while the newest alert is failing", () => {
    const failing = delivery({
      status: "failing",
      delivered_at: undefined,
      results: [{ at: "2026-12-02T14:07:00", status_code: 502 }],
    });
    expect(status(hook([failing, delivery({})]), NOW)).toEqual({
      state: "part",
      text: "Alerts aren't reaching hooks.slack.com",
      detail: "it answered 502 at 14:07; qbrix keeps trying until 3 Dec 14:07",
    });
  });

  it("leaves a failed test to the answer beside its button", () => {
    const test = delivery({ kind: "test", status: "failed", delivered_at: undefined, results: [{ at: "2026-12-02T14:50:00", status_code: 404 }] });
    expect(status(hook([test, delivery({})]), NOW).state).toBe("ok");
  });
});
