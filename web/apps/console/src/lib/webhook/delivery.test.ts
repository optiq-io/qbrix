import { describe, expect, it } from "vitest";
import type { Webhook, WebhookDelivery } from "@/lib/api/types";
import { beneath, carried, destination, host, result, status, testAnswer, when } from "./delivery";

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

describe("destination", () => {
  it("names Slack, else the host", () => {
    expect(destination("https://hooks.slack.com/…")).toBe("Slack");
    expect(destination("https://alerts.acme.test/…")).toBe("alerts.acme.test");
  });
});

describe("when", () => {
  it("reads near moments the way the board does", () => {
    expect(when("2026-12-02T14:59:30", NOW)).toBe("Just now");
    expect(when("2026-12-02T15:00:40", NOW)).toBe("Just now");
    expect(when("2026-12-02T14:06:00", NOW)).toBe("14:06 today");
    expect(when("2026-12-01T16:20:00", NOW)).toBe("Yesterday 16:20");
    expect(when("2026-12-03T14:06:00", NOW)).toBe("14:06 tomorrow");
    expect(when("2026-11-28T18:40:00", NOW)).toBe("28 Nov 18:40");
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

  it("is a test by who sent it", () => {
    expect(carried(delivery({ kind: "test", summary: "Test from Ada · qbrix", sent_by: { id: "u1", name: "Ada" } }))).toBe(
      "Test, sent by Ada",
    );
  });
});

describe("beneath", () => {
  it("names the loops a message carried", () => {
    expect(beneath(delivery({ loops: ["Checkout headline", "Pricing page CTA"] }))).toBe(
      "Checkout headline, Pricing page CTA",
    );
    expect(beneath(delivery({ loops: ["Checkout headline"] }))).toBeUndefined();
  });

  it("says how a failing delivery has gone", () => {
    const failing = delivery({ status: "failing", attempts: 7, results: [{ at: "2026-12-02T14:07:00", status_code: 502 }] });
    expect(beneath(failing)).toBe("502 · 7 tries");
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
    expect(result(retried, NOW)).toEqual({ state: "part", label: "502, retried, 200" });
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
    expect(result(failing, NOW)).toEqual({ state: "part", label: "failing, retrying until 14:07 tomorrow" });
  });

  it("says a failed test's answer", () => {
    const failed = delivery({ kind: "test", status: "failed", delivered_at: undefined, results: [{ at: "2026-12-02T14:07:00", status_code: 404 }] });
    expect(result(failed, NOW)).toEqual({ state: "no", label: "failed, 404" });
  });
});

describe("testAnswer", () => {
  const SLACK = "https://hooks.slack.com/…";

  it("says who answered a delivered test", () => {
    expect(testAnswer(delivery({ kind: "test" }), SLACK)).toEqual({
      delivered: true,
      text: "Delivered: hooks.slack.com answered 200.",
    });
  });

  it("explains Slack's 404", () => {
    const failed = delivery({ kind: "test", status: "failed", results: [{ at: "2026-12-02T14:07:00", status_code: 404 }] });
    const found = testAnswer(failed, SLACK);
    expect(found.text).toBe("Not delivered: hooks.slack.com answered 404.");
    expect(found.note).toMatch(/^Slack answers 404 when the webhook was removed on its side\./);
    expect(found.note).toMatch(/A test isn't retried\.$/);
  });

  it("names the error when nothing answered", () => {
    const failed = delivery({ kind: "test", status: "failed", results: [{ at: "2026-12-02T14:07:00", error: "no answer within 10 seconds" }] });
    expect(testAnswer(failed, SLACK)).toEqual({
      delivered: false,
      text: "Not delivered: no answer within 10 seconds.",
      note: "A test isn't retried.",
    });
  });
});

describe("status", () => {
  it("is where alerts go, and when one last arrived", () => {
    expect(status(hook([delivery({})]), NOW)).toEqual({
      state: "ok",
      text: "Sending to hooks.slack.com",
      detail: "last delivery 14:07 today, 200",
    });
    expect(status(hook([]), NOW)).toEqual({ text: "Sending to hooks.slack.com", detail: "nothing delivered yet" });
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
      detail: "it answered 502 at 14:07; qbrix keeps trying each alert for a day",
    });
  });

  it("leaves a failed test to the answer in its place", () => {
    const test = delivery({ kind: "test", status: "failed", delivered_at: undefined, results: [{ at: "2026-12-02T14:50:00", status_code: 404 }] });
    expect(status(hook([test, delivery({})]), NOW).state).toBe("ok");
  });
});
