import { addDays, format, isSameDay } from "date-fns";
import type { Signal } from "@qbrix/ui/components/health";
import { signalDetail } from "../alert/alert";
import type {
  AlertSignal,
  Loop,
  LoopCycle,
  LoopMilestone,
  LoopResults,
  LoopServing,
  MentionEntry,
  ResultsRange,
} from "@/lib/api/types";
import { runningChances } from "./chances";
import type { FactValue } from "@/lib/header/fact";
import type { LoopStatus } from "@/lib/header/status";
import { mergedLine } from "./mention";
import { duration, pausedFor, type Pause } from "./pause";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ERRORS_NEED_A_LOOK = 0.01;
const MIN_OPTIONS = 2;
const LEADER_CHANGED = "loop.leader_changed";

const COUNT_WORD: Record<number, string> = {
  1: "One",
  2: "Two",
  3: "Three",
  4: "Four",
  5: "Five",
  6: "Six",
  7: "Seven",
  8: "Eight",
  9: "Nine",
  10: "Ten",
};

const EVEN_SHARE: Record<number, string> = { 2: "near half", 3: "near a third" };

export const DRAFT_SIGNALS: Signal[] = [
  { label: "Decision errors", value: "none" },
  { label: "Outcomes arriving", value: "—" },
  { label: "Outcomes learned", value: "after launch" },
  { label: "Waiting to seal", value: "—" },
];

const STEP_WORD: Record<number, string> = {
  [MINUTE]: "minute",
  [5 * MINUTE]: "5 minutes",
  [15 * MINUTE]: "15 minutes",
  [30 * MINUTE]: "30 minutes",
  [HOUR]: "hour",
  [3 * HOUR]: "3 hours",
  [6 * HOUR]: "6 hours",
  [12 * HOUR]: "12 hours",
  [DAY]: "day",
};

function plural(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

/** the largest unit that fits: "40 seconds", "20 minutes", "3 hours", "12 days" */
export function span(seconds: number): string {
  if (seconds < MINUTE) return plural(Math.max(0, Math.floor(seconds)), "second");
  if (seconds < HOUR) return plural(Math.floor(seconds / MINUTE), "minute");
  if (seconds < DAY) return plural(Math.floor(seconds / HOUR), "hour");
  return plural(Math.floor(seconds / DAY), "day");
}

export function ago(at: string | null, now: number): string | undefined {
  return at ? `${span((now - Date.parse(at)) / 1000)} ago` : undefined;
}

export function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

function preciseRate(rate: number): string {
  if (rate === 0) return "0%";
  const digits = rate < 0.1 ? 2 : 1;
  return `${(rate * 100).toFixed(digits)}%`;
}

function cycleAgeSec(cycle: LoopCycle | null, now: number): number {
  return cycle?.started_at ? Math.max(1, (now - Date.parse(cycle.started_at)) / 1000) : 0;
}

export function rate(perSecond: number): string {
  return perSecond < 10 ? perSecond.toFixed(1).replace(/\.0$/, "") : Math.round(perSecond).toLocaleString("en");
}

export function loopCounters(results: LoopResults, now: number): Record<string, string | undefined> {
  return {
    rate: rate(results.decisions_per_second),
    learned: ago(results.health.last_learned_at, now),
    calls: results.calls.draft.toLocaleString("en"),
    retired: ago(results.cycle?.ended_at ?? null, now),
  };
}

function sum(results: LoopResults | undefined, field: "decisions" | "waiting"): number {
  return results?.share?.options.reduce((total, option) => total + option[field], 0) ?? 0;
}

/** the option this cycle's newest leader event names, read from newest first */
function ahead(milestones: LoopMilestone[], cycleId: string | undefined): string | undefined {
  const named = milestones.find((m) => m.kind === LEADER_CHANGED && m.cycle_id === cycleId);
  return named?.diff[0]?.after ?? undefined;
}

export function signedPercent(value: number): string {
  return `${value < 0 ? "−" : "+"}${Math.abs(value * 100).toFixed(1)}%`;
}

function lift(results: LoopResults | undefined): FactValue | undefined {
  const value = results?.lift?.value;
  if (value === null || value === undefined) return undefined;
  const signed = signedPercent(value);
  return results?.lift?.early ? { value: signed, caption: "early · vs an even split" } : signed;
}

/** a metric's window as drawn: exact, and in hours up to a day */
export function windowLabel(seconds: number): string {
  if (seconds > DAY && seconds % DAY === 0) return plural(seconds / DAY, "day");
  if (seconds % HOUR === 0) return plural(seconds / HOUR, "hour");
  if (seconds % MINUTE === 0) return plural(seconds / MINUTE, "minute");
  return plural(seconds, "second");
}

function sealTime(at: number, now: number): string {
  if (at <= now) return "now";
  if (isSameDay(at, now)) return format(at, "HH:mm");
  if (isSameDay(at, addDays(now, 1))) return `tomorrow ${format(at, "HH:mm")}`;
  return format(at, "d MMM HH:mm");
}

/** when the earliest decision made so far seals */
export function firstSeal(cycle: LoopResults | undefined, windowSeconds: number, now: number): FactValue {
  const first = cycle?.share?.series.find((point) => point.decisions.some((count) => count > 0));
  if (!first) {
    return { value: "—", caption: `${windowLabel(windowSeconds)} after the first decision` };
  }
  const started = cycle?.cycle?.started_at ? Date.parse(cycle.cycle.started_at) : 0;
  return sealTime(Math.max(started, Date.parse(first.at)) + windowSeconds * 1000, now);
}

export function fallbackName(loop: Pick<Loop, "fallback" | "options">): string {
  return loop.options.find((option) => option.key === loop.fallback)?.name ?? loop.fallback;
}

/** kept through a person's pause, so a paused loop can have one too */
export function committedName(loop: Pick<Loop, "committed" | "options">): string | undefined {
  if (!loop.committed) return undefined;
  return loop.options.find((option) => option.key === loop.committed)?.name ?? loop.committed;
}

/** `mention` is the merged pull request a code check names, drawn as its reference before the detail */
export type ReadyCheck = { label: string; detail: string; done: boolean; optional?: boolean; mention?: MentionEntry };

export type Readiness = { checks: ReadyCheck[]; done: number; required: number };

function optionCount(count: number): string {
  const word = COUNT_WORD[count] ?? String(count);
  return `${word} ${count === 1 ? "option" : "options"}`;
}

/** what a draft has so far. it informs and gates nothing: launching is always possible */
/** webhook: where alerts also go, when the workspace has one */
/** `code` is the draft's merged pull request: optional, so it never holds a launch back */
export function readiness(loop: Loop, results: LoopResults | undefined, webhook?: string, code?: MentionEntry): Readiness {
  const calls = results?.calls.draft ?? 0;
  const required: ReadyCheck[] = [
    {
      label: optionCount(loop.options.length),
      detail: loop.options.map((option) => option.name).join(", "),
      done: loop.options.length >= MIN_OPTIONS,
    },
    {
      label: "A metric",
      detail: `${loop.metric.name}, window ${windowLabel(loop.metric.window_seconds)}`,
      done: true,
    },
    {
      label: "select calls arriving",
      detail: calls
        ? `${calls.toLocaleString("en")} in the last hour · all answered with the fallback`
        : "none in the last hour · the calls are under Wire it",
      done: calls > 0,
    },
  ];
  return {
    checks: [
      ...required,
      ...(code
        ? [{ label: "Its code", detail: `${mergedLine(code, false)}  ·  optional`, done: true, optional: true, mention: code }]
        : []),
      {
        label: "Alerts webhook",
        detail: webhook
          ? `set up · alerts also go to ${webhook}`
          : "optional · not set up · alerts only reach the console without it",
        done: !!webhook,
        optional: true,
      },
    ],
    done: required.filter((check) => check.done).length,
    required: required.length,
  };
}

export function launchConsequence(loop: Pick<Loop, "options">): { title: string; body: string } {
  const share = EVEN_SHARE[loop.options.length] ?? "near an even share";
  return {
    title: "Launching starts cycle 1 for everyone.",
    body: `Each option starts ${share} of decisions and moves as qbrix learns. A launched loop can't go back to a draft.`,
  };
}

export function deleteConsequence(
  loop: Pick<Loop, "key">,
  results: Pick<LoopResults, "calls"> | undefined,
): { title: string; body: string } {
  const calls = results?.calls.draft ?? 0;
  const arriving =
    calls > 0
      ? ` Your code called it ${calls.toLocaleString("en")} ${calls === 1 ? "time" : "times"} in the last hour; from now on those calls get not found instead of the fallback.`
      : "";
  return {
    title: "Deleting removes this draft for good.",
    body: `It can't be undone, and ${loop.key} is free for a new loop at once.${arriving}`,
  };
}

function across(count: number): string {
  if (count === 2) return "both options";
  return `all ${(COUNT_WORD[count] ?? String(count)).toLowerCase()} options`;
}

function cycleName(loop: Pick<Loop, "cycle">): string {
  return loop.cycle ? `cycle ${loop.cycle.number}` : "the cycle";
}

function deliveryReach(loop: Pick<Loop, "delivery" | "fallback" | "options">): string {
  const everyone = loop.delivery.audience.length === 0 && loop.delivery.rollout === 100;
  return everyone
    ? "It goes to every call."
    : `It goes to every call inside the delivery; calls outside it still get ${fallbackName(loop)}.`;
}

export function commitConsequence(loop: Loop): { title: string; body: string } {
  return {
    title: "Committing serves one option to everyone this loop decides for.",
    body: `${deliveryReach(loop)} It keeps learning from its own outcomes in ${cycleName(loop)}, and the other options stop being served. Reopen to go back to learning across ${across(loop.options.length)}, in the same cycle.`,
  };
}

export function reopenConsequence(loop: Loop): { title: string; body: string } {
  const option = committedName(loop) ?? "the committed option";
  return {
    title: `Reopening goes back to learning across ${across(loop.options.length)}, in ${cycleName(loop)}.`,
    body: `qbrix chooses again from what ${cycleName(loop)} has learned, including ${option}'s outcomes while it was committed; nothing starts from scratch.`,
  };
}

export function pauseConsequence(loop: Loop): { title: string; body: string } {
  const cycle = cycleName(loop);
  const committed = committedName(loop);
  const resuming = committed ? `resuming serves ${committed} again` : `resuming continues ${cycle} where it left off`;
  return {
    title: `Pausing serves ${fallbackName(loop)}, the fallback, to every call.`,
    body: `Decisions already made keep sealing as their outcomes arrive, and ${cycle} learns from them. qbrix never resumes on its own; ${resuming}.`,
  };
}

export function retireConsequence(loop: Loop): { title: string; body: string } {
  return {
    title: "Retiring can't be undone.",
    body: `Every call gets ${fallbackName(loop)}, the fallback, from now on, and ${cycleName(loop)} ends. Decisions already made keep sealing until their windows close. ${loop.name} stays readable with its history and results, and ${loop.key} stays taken: to serve this choice again, create a new loop.`,
  };
}

export function servingSentence(
  action: "commit" | "reopen" | "pause" | "retire",
  { loop, serving_within_seconds: seconds }: LoopServing,
): string {
  const served = {
    commit: committedName(loop) ?? "the committed option",
    reopen: "the engine's choices",
    pause: fallbackName(loop),
    retire: fallbackName(loop),
  }[action];
  return `Serving ${served} within ${seconds} s`;
}

export function loopFacts(
  status: LoopStatus,
  loop: Loop,
  {
    cycle,
    day,
    pause,
    milestones = [],
    committedAt,
    decisionsInTotal,
    launchedAt,
  }: {
    cycle: LoopResults | undefined;
    day: LoopResults | undefined;
    pause?: Pause | null;
    milestones?: LoopMilestone[];
    committedAt?: number;
    /** every cycle's decisions, read for a retired loop */
    decisionsInTotal?: number;
    /** when its first cycle started: live_since moves on every resume */
    launchedAt?: number;
  },
  now: number,
): Record<string, FactValue | undefined> {
  if (status === "paused") {
    return {
      serving: fallbackName(loop),
      pausedFor: pause ? pausedFor(pause, now) : undefined,
      answered: cycle?.calls.paused.toLocaleString("en"),
    };
  }
  if (status === "committed") {
    return {
      serving: committedName(loop),
      committedFor:
        committedAt === undefined
          ? undefined
          : { value: duration(now - committedAt), caption: `since ${format(committedAt, "d MMM")}` },
      decisions: cycle?.calls.committed.toLocaleString("en"),
      waiting: cycle ? sum(cycle, "waiting").toLocaleString("en") : undefined,
    };
  }
  if (status === "retired") {
    const ended = loop.cycle?.ended_at;
    return {
      lastAhead: ahead(milestones, loop.cycle?.id),
      decisions: decisionsInTotal?.toLocaleString("en"),
      ranFor: ended && launchedAt !== undefined ? span((Date.parse(ended) - launchedAt) / 1000) : undefined,
    };
  }
  if (status === "draft") {
    const { done, required } = readiness(loop, cycle);
    return {
      calls: cycle?.calls.draft.toLocaleString("en"),
      serving: fallbackName(loop),
      ready: `${done} of ${required}`,
    };
  }
  if (status === "warming_up") {
    const outcomes = cycle?.health.outcomes.learned;
    return {
      decisions: sum(cycle, "decisions").toLocaleString("en"),
      outcomes: outcomes === undefined ? undefined : { value: outcomes.toLocaleString("en"), caption: "last hour" },
      firstSeal: firstSeal(cycle, loop.metric.window_seconds, now),
    };
  }
  const leader = ahead(milestones, cycle?.cycle?.id);
  const share = day?.share?.options.find((option) => option.name === leader)?.share;
  return {
    ahead: leader,
    share: share !== undefined && share !== null ? percent(share) : undefined,
    lift: lift(cycle),
    waiting: cycle ? sum(cycle, "waiting").toLocaleString("en") : undefined,
  };
}

function warned(results: LoopResults, signal: AlertSignal, now: number): Pick<Signal, "state" | "detail"> | null {
  const alert = results.health.alerts?.find((open) => open.signal === signal);
  if (!alert) return null;
  return { state: "part", detail: signalDetail(alert, results.health, now) };
}

/** `unmeasured` replaces the error rate when there is none: a paused loop makes no decisions */
export function healthSignals(results: LoopResults | undefined, now: number, unmeasured?: Signal): Signal[] {
  if (!results) return [];
  const { decision_errors: errors, outcomes, last_outcome_at: lastOutcome } = results.health;
  const calls = results.calls.live + errors;
  const errorRate = calls ? errors / calls : 0;
  const arrived = outcomes.learned + outcomes.invalid + outcomes.late + outcomes.duplicate;
  const answered = Object.values(results.calls).reduce((total, count) => total + count, 0);
  return [
    unmeasured ?? {
      label: "Decision errors",
      value: preciseRate(errorRate),
      state: errorRate >= ERRORS_NEED_A_LOOK ? "part" : "ok",
    },
    {
      label: "Calls, last hour",
      value: answered.toLocaleString("en"),
      state: answered ? "ok" : undefined,
      ...warned(results, "calls_stopped", now),
    },
    {
      label: "Outcomes arriving",
      value: ago(lastOutcome, now) ?? "—",
      state: lastOutcome ? "ok" : undefined,
      ...warned(results, "outcomes_stopped", now),
    },
    {
      label: "Outcomes learned",
      value: arrived ? preciseRate(outcomes.learned / arrived) : "—",
      state: arrived ? "ok" : undefined,
      ...warned(results, "outcomes_not_learned", now),
    },
    { label: "Waiting to seal", value: sum(results, "waiting").toLocaleString("en") },
  ];
}

export function chartCaption(results: LoopResults, range: ResultsRange, firstRun: boolean): string | undefined {
  const { cycle, share } = results;
  if (!cycle?.started_at || !share) return undefined;
  const started = Date.parse(cycle.started_at);
  if (firstRun && range === "cycle") {
    const word = STEP_WORD[share.step_seconds] ?? "interval";
    return `cycle ${cycle.number} · by ${word} since ${format(started, "HH:mm")}`;
  }
  if (range === "24h") return `cycle ${cycle.number}, last 24 hours`;
  if (range === "7d") return `cycle ${cycle.number}, last 7 days`;
  const until = cycle.ended_at ? format(Date.parse(cycle.ended_at), "d MMM") : "now";
  return `cycle ${cycle.number}, ${format(started, "d MMM")} to ${until}`;
}

export function nowLine(status: LoopStatus, cycle: LoopCycle, now: number): string {
  const age = cycleAgeSec(cycle, now);
  if (status === "warming_up") return `Cycle ${cycle.number}, ${span(age)} in · ${runningChances(cycle, now) ?? "learning"}`;
  const doing =
    status === "paused"
      ? status
      : status === "committed"
        ? "committed, still learning"
        : (runningChances(cycle, now) ?? "learning");
  return `Day ${Math.floor(age / DAY) + 1} of cycle ${cycle.number} · ${doing}`;
}
