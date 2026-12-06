import { describe, expect, it } from "vitest";
import type { Loop, LoopMilestone, LoopResults } from "@/lib/api/types";
import {
  chartCaption,
  commitConsequence,
  fallbackName,
  firstSeal,
  deleteConsequence,
  healthSignals,
  launchConsequence,
  loopCounters,
  loopFacts,
  nowLine,
  pauseConsequence,
  readiness,
  reopenConsequence,
  retireConsequence,
  servingSentence,
  windowLabel,
} from "./fact";

const NOW = new Date(2026, 9, 30, 14, 20).getTime();
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const cycleFrom = (startedAt: number) =>
  ({ id: "c", number: 2, started_at: new Date(startedAt).toISOString() }) as NonNullable<LoopResults["cycle"]>;

function results(overrides: Partial<LoopResults> = {}, startedAt = NOW - 12 * DAY): LoopResults {
  return {
    cycle: cycleFrom(startedAt),
    range: "cycle",
    share: {
      since: new Date(startedAt).toISOString(),
      until: new Date(NOW).toISOString(),
      step_seconds: 60,
      options: [
        { key: "a", name: "Ships today", decisions: 42, share: 0.42, sealed: 30, waiting: 12 },
        { key: "b", name: "Pay in one tap", decisions: 58, share: 0.58, sealed: 40, waiting: 18 },
      ],
      series: [],
    },
    lift: { value: 0.062, early: false, since: "", until: "" },
    calls: { live: 3600, committed: 0, outside_delivery: 0, draft: 0, paused: 0, retired: 0 },
    decisions_per_second: 38.4,
    health: {
      alerts: [],
      decision_errors: 0,
      outcomes: { learned: 90, invalid: 0, late: 5, duplicate: 5 },
      last_outcome_at: new Date(NOW - 12_000).toISOString(),
      last_learned_at: new Date(NOW - 40_000).toISOString(),
      ledger_lag_ms: 100,
    },
    ...overrides,
  };
}

const LOOP = { metric: { window_seconds: 86_400 } } as Loop;

describe("loopCounters", () => {
  it("reads the rate and when it learned", () => {
    const counters = loopCounters(results(), NOW);
    expect(counters.rate).toBe("38");
    expect(counters.learned).toBe("40 seconds ago");
  });

  it("keeps a decimal below ten, and none when it's whole", () => {
    expect(loopCounters(results({ decisions_per_second: 0.44 }), NOW).rate).toBe("0.4");
    expect(loopCounters(results({ decisions_per_second: 0 }), NOW).rate).toBe("0");
    expect(loopCounters(results({ decisions_per_second: 1 }), NOW).rate).toBe("1");
  });

  it("leaves a loop that hasn't learned to the row's dash", () => {
    const health = { ...results().health, last_learned_at: null };
    expect(loopCounters(results({ health }), NOW).learned).toBeUndefined();
  });
});

function leaderEvent(after: string, cycleId = "c", id = "l1"): LoopMilestone {
  return {
    id,
    kind: "loop.leader_changed",
    at: new Date(NOW).toISOString(),
    first_at: null,
    count: 1,
    loop: { id: "l", key: "l", name: "L" },
    cycle_id: cycleId,
    source: "qbrix",
    pieces: [],
    diff: [{ field: "leader", before: null, after }],
  };
}

describe("loopFacts, live", () => {
  it("is ahead on the newest leader event, with that option's share of the last 24 hours", () => {
    const milestones = [leaderEvent("Ships today"), leaderEvent("Pay in one tap", "c", "l0")];
    const facts = loopFacts("live", LOOP, { cycle: results(), day: results(), milestones }, NOW);
    expect(facts.ahead).toBe("Ships today");
    expect(facts.share).toBe("42%");
    expect(facts.waiting).toBe("30");
  });

  it("names nobody until a leader has been named", () => {
    const facts = loopFacts("live", LOOP, { cycle: results(), day: results() }, NOW);
    expect(facts.ahead).toBeUndefined();
    expect(facts.share).toBeUndefined();
  });

  it("names nobody from an earlier cycle", () => {
    const milestones = [leaderEvent("Ships today", "an-earlier-cycle")];
    const facts = loopFacts("live", LOOP, { cycle: results(), day: results(), milestones }, NOW);
    expect(facts.ahead).toBeUndefined();
  });

  it("keeps naming the leader when the last day has no decisions", () => {
    const share = { ...results().share!, options: results().share!.options.map((o) => ({ ...o, share: null })) };
    const milestones = [leaderEvent("Ships today")];
    const facts = loopFacts("live", LOOP, { cycle: results(), day: results({ share }), milestones }, NOW);
    expect(facts.ahead).toBe("Ships today");
    expect(facts.share).toBeUndefined();
  });

  it("signs lift, marks it early, and has none without a value", () => {
    const read = (lift: LoopResults["lift"]) =>
      loopFacts("live", LOOP, { cycle: results({ lift }), day: undefined }, NOW).lift;
    expect(read({ value: 0.062, early: false, since: "", until: "" })).toBe("+6.2%");
    expect(read({ value: -0.01, early: true, since: "", until: "" })).toEqual({
      value: "−1.0%",
      caption: "early · vs an even split",
    });
    expect(read({ value: null, early: true, since: "", until: "" })).toBeUndefined();
    expect(read(null)).toBeUndefined();
  });
});

describe("firstSeal", () => {
  const withFirstDecision = (at: number) => {
    const base = results({}, at);
    return { ...base, share: { ...base.share!, series: [{ at: new Date(at).toISOString(), decisions: [1, 0] }] } };
  };

  it("is the first decision plus the window", () => {
    expect(firstSeal(withFirstDecision(NOW - 20 * MINUTE), 86_400, NOW)).toBe("tomorrow 14:00");
    expect(firstSeal(withFirstDecision(NOW - 20 * MINUTE), 3_600, NOW)).toBe("15:00");
  });

  it("reads now once that has passed and it hasn't sealed yet", () => {
    expect(firstSeal(withFirstDecision(NOW - 2 * DAY), 86_400, NOW)).toBe("now");
  });

  it("waits on a first decision", () => {
    expect(firstSeal(results(), 86_400, NOW)).toEqual({ value: "—", caption: "24 hours after the first decision" });
  });
});

describe("loopFacts, warming up", () => {
  it("captions outcomes for the hour its counter covers", () => {
    const facts = loopFacts("warming_up", LOOP, { cycle: results(), day: undefined }, NOW);
    expect(facts.decisions).toBe("100");
    expect(facts.outcomes).toEqual({ value: "90", caption: "last hour" });
  });
});

describe("loopFacts, paused", () => {
  const loop = { fallback: "a", options: [{ key: "a", name: "Relevance" }] } as Loop;
  const cycle = results({ calls: { live: 0, committed: 0, outside_delivery: 0, draft: 0, paused: 1214, retired: 0 } });
  const pause = { id: "p", at: NOW - 89 * MINUTE, byQbrix: true, evidence: null };

  it("reads what's served, for how long and how many it answered", () => {
    expect(loopFacts("paused", loop, { cycle, day: undefined, pause }, NOW)).toEqual({
      serving: "Relevance",
      pausedFor: { value: "1 h 29 m", caption: "since 12:51" },
      answered: "1,214",
    });
  });

  it("leaves Paused for to a dash when the pause isn't in the changes", () => {
    expect(loopFacts("paused", loop, { cycle, day: undefined, pause: null }, NOW).pausedFor).toBeUndefined();
  });
});

describe("healthSignals", () => {
  it("reads each signal from the counters", () => {
    expect(healthSignals(results(), NOW).map(({ label, value }) => [label, value])).toEqual([
      ["Decision errors", "0%"],
      ["Calls, last hour", "3,600"],
      ["Outcomes arriving", "12 seconds ago"],
      ["Outcomes learned", "90.0%"],
      ["Waiting to seal", "30"],
    ]);
  });

  it("takes a paused loop's errors from the pause, however clean the last hour reads", () => {
    const atPause = { label: "Decision errors", value: "9.0% at pause", state: "part" as const };
    expect(healthSignals(results(), NOW, atPause)[0]).toEqual(atPause);
  });

  it("dashes outcomes before any arrive", () => {
    const health = {
      ...results().health,
      outcomes: { learned: 0, invalid: 0, late: 0, duplicate: 0 },
      last_outcome_at: null,
    };
    const signals = healthSignals(results({ health }), NOW);
    expect(signals[2]).toEqual({ label: "Outcomes arriving", value: "—", state: undefined });
    expect(signals[3].value).toBe("—");
  });

  it("turns a warned signal amber with what qbrix saw", () => {
    const warning = {
      id: "a1",
      signal: "outcomes_stopped" as const,
      opened_at: new Date(NOW - 3_600_000).toISOString(),
      resolved_at: null,
      resolution: null,
      resolved_by: null,
      loop: { id: "l", key: "l", name: "L" },
      cycle_id: "c",
      evidence: {
        signal: "outcomes_stopped" as const,
        decisions_since_outcome: 1240,
        usual_decisions_per_outcome: 20,
        last_outcome_at: null,
        silent_since: new Date(NOW - 7_200_000).toISOString(),
        window_sec: 300,
        checked_at: new Date(NOW - 3_600_000).toISOString(),
      },
      pieces: [],
    };
    const signals = healthSignals(results({ health: { ...results().health, alerts: [warning] } }), NOW);
    expect(signals[2]).toMatchObject({ label: "Outcomes arriving", state: "part", detail: "none in its last 1,240 decisions" });
    expect(signals[1].state).toBe("ok");
  });
});

describe("wording", () => {
  it("captions the chart for its range", () => {
    const started = new Date(2026, 9, 3, 14, 0).getTime();
    const r = results({}, started);
    expect(chartCaption(r, "cycle", false)).toBe("cycle 2, 3 Oct to now");
    expect(chartCaption(r, "24h", false)).toBe("cycle 2, last 24 hours");
    expect(chartCaption(r, "cycle", true)).toBe("cycle 2 · by minute since 14:00");
  });

  it("says how far into the cycle it is", () => {
    expect(nowLine("live", cycleFrom(NOW - 11.5 * DAY), NOW)).toBe("Day 12 of cycle 2 · learning");
    expect(nowLine("warming_up", cycleFrom(NOW - 20 * MINUTE), NOW)).toBe("Cycle 2, 20 minutes in · learning");
  });

  it("writes a window exactly", () => {
    expect(windowLabel(86_400)).toBe("24 hours");
    expect(windowLabel(7 * 86_400)).toBe("7 days");
    expect(windowLabel(3_600)).toBe("1 hour");
    expect(windowLabel(90)).toBe("90 seconds");
  });
});

const DRAFT = {
  fallback: "b",
  options: [
    { key: "a", name: "Pay in one tap" },
    { key: "b", name: "Fewer returns" },
    { key: "c", name: "Ships today" },
  ],
  metric: { name: "checkout_completed", window_seconds: 86_400 },
} as Loop;
const draftResults = (draft: number) =>
  results({ cycle: null, share: null, lift: null, calls: { live: 0, committed: 0, outside_delivery: 0, draft, paused: 0, retired: 0 } });

describe("a draft", () => {
  it("reads its calls, its fallback and how much is ready", () => {
    expect(loopFacts("draft", DRAFT, { cycle: draftResults(1214), day: undefined }, NOW)).toEqual({
      calls: "1,214",
      serving: "Fewer returns",
      ready: "3 of 3",
    });
  });

  it("isn't ready until select calls arrive, and shows what to do", () => {
    const { checks, done, required } = readiness(DRAFT, draftResults(0));
    expect([done, required]).toEqual([2, 3]);
    expect(checks[2]).toMatchObject({ label: "select calls arriving", done: false });
    expect(checks[2].detail).toContain("Wire it");
  });

  it("names its options and its metric's window", () => {
    const { checks } = readiness(DRAFT, draftResults(214));
    expect(checks[0]).toEqual({ label: "Three options", detail: "Pay in one tap, Fewer returns, Ships today", done: true });
    expect(checks[1].detail).toBe("checkout_completed, window 24 hours");
    expect(checks[2].detail).toBe("214 in the last hour · all answered with the fallback");
  });

  it("never counts the optional webhook", () => {
    const { checks, required } = readiness(DRAFT, draftResults(214));
    expect(checks.filter((check) => check.optional).map((check) => check.label)).toEqual(["Alerts webhook"]);
    expect(required).toBe(3);
  });

  it("marks the webhook done once the workspace has one, still without counting it", () => {
    const without = readiness(DRAFT, draftResults(214)).checks.find((check) => check.optional);
    const { checks, done } = readiness(DRAFT, draftResults(214), "hooks.slack.com");
    expect(without?.done).toBe(false);
    expect(checks.find((check) => check.optional)).toMatchObject({
      done: true,
      detail: "set up · alerts also go to hooks.slack.com",
    });
    expect(done).toBe(3);
  });

  it("names the merged pull request as its code, optional, before the webhook", () => {
    const code = {
      type: "mention",
      id: "m1",
      kind: "pull_request",
      repository: "acme/shop",
      number: 491,
      sha: null,
      title: "Track checkout",
      author: "ada",
      state: "merged",
      url: "https://github.com/acme/shop/pull/491",
      at: "2026-10-04T13:31:00Z",
      opened_at: "2026-10-02T08:14:00Z",
      merged_at: "2026-10-04T13:31:00Z",
      closed_at: null,
      merged_by: "grace",
    } as const;
    const { checks, done, required } = readiness(DRAFT, draftResults(0), undefined, code);
    expect(checks.map((check) => check.label).slice(-2)).toEqual(["Its code", "Alerts webhook"]);
    expect(checks.at(-2)).toMatchObject({ done: true, optional: true, detail: "merged by grace, 4 Oct  ·  optional" });
    expect([done, required]).toEqual([2, 3]);
  });

  it("counts one option as not ready", () => {
    const [check] = readiness({ ...DRAFT, options: DRAFT.options.slice(0, 1) }, draftResults(1)).checks;
    expect(check).toMatchObject({ label: "One option", done: false });
  });

  it("falls back to the key when no option matches", () => {
    expect(fallbackName({ fallback: "gone", options: [] })).toBe("gone");
  });

  it("says each option's starting share by how many there are", () => {
    const body = (count: number) => launchConsequence({ options: Array(count).fill(DRAFT.options[0]) }).body;
    expect(body(2)).toContain("near half");
    expect(body(3)).toContain("near a third");
    expect(body(5)).toContain("near an even share");
  });
});

describe("deleteConsequence", () => {
  const calls = (draft: number) => ({ calls: { live: 0, committed: 0, outside_delivery: 0, draft, paused: 0, retired: 0 } });

  it("says it can't be undone and the key is free", () => {
    const { title, body } = deleteConsequence({ key: "checkout-headline" }, calls(0));
    expect(title).toBe("Deleting removes this draft for good.");
    expect(body).toBe("It can't be undone, and checkout-headline is free for a new loop at once.");
  });

  it("says calls arriving stop getting the fallback", () => {
    expect(deleteConsequence({ key: "k" }, calls(1)).body).toContain("called it 1 time in the last hour");
    expect(deleteConsequence({ key: "k" }, calls(1_240)).body).toContain(
      "called it 1,240 times in the last hour; from now on those calls get not found instead of the fallback.",
    );
  });

  it("says nothing about calls before results arrive", () => {
    expect(deleteConsequence({ key: "k" }, undefined).body).not.toContain("called");
  });
});

const STATE_LOOP = {
  key: "checkout-headline",
  name: "Checkout headline",
  state: "live",
  committed: null,
  live_since: new Date(NOW - 17 * DAY).toISOString(),
  fallback: "c",
  delivery: { audience: [], rollout: 100, schedule: { hours: null, starts_on: null, timezone: null } },
  options: [
    { id: "1", key: "a", name: "Ships today", config: {} },
    { id: "2", key: "b", name: "Pay in one tap", config: {} },
    { id: "3", key: "c", name: "Fewer returns", config: {} },
  ],
  cycle: { id: "c2", number: 2, started_at: new Date(NOW - 12 * DAY).toISOString(), ended_at: null },
} as unknown as Loop;

describe("servingSentence", () => {
  const serving = (loop: Partial<Loop>) => ({ loop: { ...STATE_LOOP, ...loop } as Loop, serving_within_seconds: 30 });

  it("names the option a commit serves", () => {
    expect(servingSentence("commit", serving({ state: "committed", committed: "b" }))).toBe(
      "Serving Pay in one tap within 30 s",
    );
  });

  it("serves the engine's choices after a reopen", () => {
    expect(servingSentence("reopen", serving({}))).toBe("Serving the engine's choices within 30 s");
  });

  it("names the fallback a pause or a retire serves", () => {
    expect(servingSentence("pause", serving({ state: "paused" }))).toBe("Serving Fewer returns within 30 s");
    expect(servingSentence("retire", serving({ state: "retired" }))).toBe("Serving Fewer returns within 30 s");
  });
});

describe("loopFacts, committed", () => {
  const committed = { ...STATE_LOOP, state: "committed", committed: "b" } as Loop;

  it("serves the committed option, since the commit", () => {
    const cycle = results({ calls: { live: 0, committed: 2214, outside_delivery: 0, draft: 0, paused: 0, retired: 0 } });
    expect(
      loopFacts("committed", committed, { cycle, day: undefined, committedAt: NOW - 2 * DAY - 4 * 60 * MINUTE }, NOW),
    ).toEqual({
      serving: "Pay in one tap",
      committedFor: { value: "2 d 4 h", caption: "since 28 Oct" },
      decisions: "2,214",
      waiting: "30",
    });
  });

  it("shows a dash for how long until the commit is in the changes read", () => {
    expect(loopFacts("committed", committed, { cycle: undefined, day: undefined }, NOW).committedFor).toBeUndefined();
  });
});

describe("loopFacts, retired", () => {
  const retired = {
    ...STATE_LOOP,
    state: "retired",
    cycle: { ...STATE_LOOP.cycle!, ended_at: new Date(NOW).toISOString() },
  } as Loop;
  const leader = { kind: "loop.leader_changed", cycle_id: "c2", diff: [{ after: "Pay in one tap" }] } as unknown as LoopMilestone;

  it("reads the last leader, every cycle's decisions and launch to retirement", () => {
    expect(
      loopFacts(
        "retired",
        retired,
        { cycle: undefined, day: undefined, milestones: [leader], decisionsInTotal: 412_880, launchedAt: NOW - 17 * DAY },
        NOW,
      ),
    ).toEqual({ lastAhead: "Pay in one tap", decisions: "412,880", ranFor: "17 days" });
  });

  it("counts when it retired", () => {
    const ended = results({ cycle: { ...cycleFrom(NOW - 12 * DAY), ended_at: new Date(NOW - 2 * 60 * MINUTE).toISOString() } });
    expect(loopCounters(ended, NOW).retired).toBe("2 hours ago");
  });
});

describe("nowLine, committed", () => {
  it("says it still learns", () => {
    expect(nowLine("committed", cycleFrom(NOW - 11.5 * DAY), NOW)).toBe("Day 12 of cycle 2 · committed, still learning");
  });
});

describe("the state actions' consequences", () => {
  it("commits for everyone the loop decides for", () => {
    expect(commitConsequence(STATE_LOOP)).toEqual({
      title: "Committing serves one option to everyone this loop decides for.",
      body: "It goes to every call. It keeps learning from its own outcomes in cycle 2, and the other options stop being served. Reopen to go back to learning across all three options, in the same cycle.",
    });
  });

  it("names the fallback for calls outside a narrowed delivery", () => {
    const narrowed = { ...STATE_LOOP, delivery: { ...STATE_LOOP.delivery, rollout: 50 } } as Loop;
    expect(commitConsequence(narrowed).body).toContain(
      "It goes to every call inside the delivery; calls outside it still get Fewer returns.",
    );
  });

  it("reopens in the same cycle, keeping what the committed option taught", () => {
    expect(reopenConsequence({ ...STATE_LOOP, state: "committed", committed: "b" } as Loop)).toEqual({
      title: "Reopening goes back to learning across all three options, in cycle 2.",
      body: "qbrix chooses again from what cycle 2 has learned, including Pay in one tap's outcomes while it was committed; nothing starts from scratch.",
    });
  });

  it("pauses to the fallback, and a committed loop resumes to its option", () => {
    expect(pauseConsequence(STATE_LOOP)).toEqual({
      title: "Pausing serves Fewer returns, the fallback, to every call.",
      body: "Decisions already made keep sealing as their outcomes arrive, and cycle 2 learns from them. qbrix never resumes on its own; resuming continues cycle 2 where it left off.",
    });
    expect(pauseConsequence({ ...STATE_LOOP, state: "committed", committed: "b" } as Loop).body).toMatch(
      /resuming serves Pay in one tap again\.$/,
    );
  });

  it("retires for good, keeping the key taken", () => {
    expect(retireConsequence(STATE_LOOP)).toEqual({
      title: "Retiring can't be undone.",
      body: "Every call gets Fewer returns, the fallback, from now on, and cycle 2 ends. Decisions already made keep sealing until their windows close. Checkout headline stays readable with its history and results, and checkout-headline stays taken: to serve this choice again, create a new loop.",
    });
  });
});

describe("chartCaption, an ended cycle", () => {
  it("runs to the day the cycle ended, not to now", () => {
    const ended = results({
      cycle: { ...cycleFrom(new Date(2026, 9, 3).getTime()), ended_at: new Date(2026, 9, 14).toISOString() },
    });
    expect(chartCaption(ended, "cycle", false)).toBe("cycle 2, 3 Oct to 14 Oct");
  });
});
