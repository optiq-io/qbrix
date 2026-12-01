import { describe, expect, it } from "vitest";
import type { Alert, ChangeEntry, Inbox, InboxItem } from "@/lib/api/types";
import { clearEyebrow, inboxSections, isSelectable, itemTime, nextInboxRow } from "./item";

const NOW = new Date(2026, 10, 30, 12, 0).getTime();
const AT = (day: number, hour: number, minute: number) => new Date(2026, 10, day, hour, minute).toISOString();

function change(id: string, overrides: Partial<ChangeEntry> = {}): ChangeEntry {
  return {
    id,
    kind: "cycle.start",
    verb: "asks to start a new cycle of",
    at: AT(30, 10, 14),
    status: "waiting",
    who: { kind: "member", user_id: "mustafa", name: "Mustafa" },
    via: { connection_id: "conn", client: "Claude Code" },
    undoes_id: null,
    level: "ask",
    asked_at: AT(30, 10, 14),
    decision: null,
    reason: null,
    note: null,
    evidence: null,
    request_id: null,
    target: { type: "loop", id: "l1", key: "pricing-cta", name: "Pricing page CTA" },
    before: null,
    after: null,
    pieces: [
      { kind: "actor", actor: { kind: "connection", name: "Claude Code", on_behalf_of: "Mustafa", via: null }, text: null, name: null },
      { kind: "text", actor: null, text: " asks to start a new cycle of ", name: null },
      { kind: "loop", actor: null, text: null, name: "Pricing page CTA" },
      { kind: "text", actor: null, text: ".", name: null },
    ],
    diff: [],
    undoable: false,
    not_undoable_reason: null,
    undone_by: null,
    count: 1,
    first_at: AT(30, 10, 14),
    ids: [id],
    ...overrides,
  } as ChangeEntry;
}

function alert(id: string, signal: Alert["signal"], resolved: string | null = null): Alert {
  return {
    id,
    signal,
    opened_at: AT(30, 3, 12),
    resolved_at: resolved,
    resolution: resolved ? "cleared" : null,
    resolved_by: resolved ? { kind: "qbrix", user_id: null, name: null } : null,
    loop: { id: "l2", key: "search-ranking", name: "Search ranking" },
    cycle_id: null,
    evidence: null,
    pieces: [
      { kind: "text", text: "qbrix paused ", name: null },
      { kind: "loop", text: null, name: "Search ranking" },
      { kind: "text", text: ": 4% of its decisions failed.", name: null },
    ],
  };
}

function item(kind: InboxItem["kind"], at: string, parts: Partial<InboxItem>): InboxItem {
  return { kind, at, change: null, asked: null, loop: null, alert: null, pull_request: null, pieces: null, ...parts };
}

function inbox(parts: Partial<Inbox>): Inbox {
  return { waiting: [], notified: [], alerts: [], suggestions: [], webhook: { configured: false }, ...parts };
}

describe("itemTime", () => {
  it("reads a time today, a weekday this week and a date before", () => {
    expect(itemTime(AT(30, 10, 14), NOW)).toBe("10:14");
    expect(itemTime(AT(24, 9, 0), NOW)).toBe("Tue");
    expect(itemTime(AT(4, 9, 0), NOW)).toBe("4 Nov");
  });
});

describe("inboxSections", () => {
  it("reads a waiting change as its actor, loop and sentence", () => {
    const { waiting } = inboxSections(inbox({ waiting: [item("change", AT(30, 10, 14), { change: change("c1") })] }), NOW);
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({
      key: "c1",
      section: "waiting",
      actor: { kind: "connection", name: "Claude Code" },
      loop: "Pricing page CTA",
      time: "10:14",
      line: "Claude Code asks to start a new cycle of Pricing page CTA.",
    });
  });

  it("reads a safety pause as qbrix's sentence about its loop", () => {
    const pause = alert("a1", "decision_errors");
    const { alerts } = inboxSections(inbox({ alerts: [item("safety_pause", pause.opened_at, { alert: pause })] }), NOW);
    expect(alerts[0]).toMatchObject({
      key: "a1",
      section: "alerts",
      actor: { kind: "qbrix" },
      loop: "Search ranking",
      time: "03:12",
      line: "qbrix paused Search ranking: 4% of its decisions failed.",
    });
  });

  it("lists warnings beside safety pauses, and only a warning opens beside the list", () => {
    const pause = alert("a1", "decision_errors");
    const warning = alert("a2", "outcomes_stopped");
    const read = inbox({
      alerts: [
        item("safety_pause", pause.opened_at, { alert: pause }),
        item("warning", warning.opened_at, { alert: warning }),
      ],
    });
    const { alerts } = inboxSections(read, NOW);
    expect(alerts.map((row) => [row.key, row.section, isSelectable(row)])).toEqual([
      ["a1", "alerts", false],
      ["a2", "alerts", true],
    ]);
  });

  it("keeps a recovered alert under for your information, saying how it ended, and leaves launch suggestions out", () => {
    const recovered = { ...alert("a3", "decision_errors", AT(30, 5, 16)), resolution: "resumed" as const };
    recovered.resolved_by = { kind: "member", user_id: "ada", name: "Ada" };
    const read = inbox({
      notified: [
        item("change", AT(30, 11, 40), { change: change("c2", { status: "applied", level: "notify" }) }),
        item("safety_pause", AT(30, 5, 16), { alert: recovered }),
      ],
      suggestions: [item("launch", AT(30, 9, 0), {})],
    });
    const { notified } = inboxSections(read, NOW);
    expect(notified.map((row) => row.key)).toEqual(["c2", "a3"]);
    expect(notified[1]).toMatchObject({ kind: "alert", ended: "Recovered · resumed by Ada after 2 h 4 m" });
    expect(isSelectable(notified[1])).toBe(false);
  });
});

describe("clearEyebrow", () => {
  it("counts what waits and what connections did on their own, not alerts that recovered", () => {
    const recovered = alert("a3", "outcomes_stopped", AT(30, 4, 0));
    const sections = inboxSections(
      inbox({
        notified: [
          item("change", AT(30, 11, 40), { change: change("c2", { status: "applied" }) }),
          item("warning", AT(30, 4, 0), { alert: recovered }),
        ],
      }),
      NOW,
    );
    expect(clearEyebrow(sections)).toEqual([
      [
        { kind: "counter", value: "0" },
        { kind: "text", text: " waiting" },
      ],
      [
        { kind: "counter", value: "1" },
        { kind: "text", text: " done on their own this week" },
      ],
    ]);
  });
});

describe("nextInboxRow", () => {
  const sections = (read: Inbox) => inboxSections(read, NOW);

  it("offers the next waiting change before an alert or a change for your information", () => {
    const read = inbox({
      waiting: [item("change", AT(30, 10, 14), { change: change("a") }), item("change", AT(30, 10, 20), { change: change("b") })],
      alerts: [item("safety_pause", AT(30, 3, 12), { alert: alert("p", "decision_errors") })],
      notified: [item("change", AT(30, 11, 40), { change: change("n", { status: "applied" }) })],
    });
    expect(nextInboxRow(sections(read), "a")?.key).toBe("b");
  });

  it("falls through to alerts, then to what was done for your information", () => {
    const withAlert = inbox({
      waiting: [item("change", AT(30, 10, 14), { change: change("a") })],
      alerts: [item("safety_pause", AT(30, 3, 12), { alert: alert("p", "decision_errors") })],
    });
    expect(nextInboxRow(sections(withAlert), "a")?.key).toBe("p");
    const notified = inbox({ notified: [item("change", AT(30, 11, 40), { change: change("n", { status: "applied" }) })] });
    expect(nextInboxRow(sections(notified), "a")?.key).toBe("n");
  });

  it("offers nothing once the inbox holds only the answered change", () => {
    const read = inbox({ waiting: [item("change", AT(30, 10, 14), { change: change("a") })] });
    expect(nextInboxRow(sections(read), "a")).toBeNull();
    expect(nextInboxRow(sections(inbox({})), "a")).toBeNull();
  });
});
