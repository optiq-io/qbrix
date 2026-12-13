import { format } from "date-fns";
import { actorName } from "@qbrix/ui/components/entity";
import type { ChangeEntry, MetricCounts, MetricDetail, MetricLoop, MetricVersion, SemanticChange } from "@/lib/api/types";
import type { FactValue } from "@/lib/header/fact";
import { actorOf } from "../loop/event";
import { windowLabel } from "../loop/fact";
import { metricTypeLabel } from "./new-metric";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function nextVersion(version: string, step: "minor" | "major"): string {
  const [major, minor] = version.split(".").map(Number);
  return step === "major" ? `${major + 1}.0` : `${major}.${minor + 1}`;
}

function isMajor(newer: string, older: string): boolean {
  return newer.split(".")[0] !== older.split(".")[0];
}

function amount(value: number): string {
  return String(value < 10 ? Math.round(value * 10) / 10 : Math.round(value));
}

export function shortSpan(seconds: number): string {
  if (seconds < MINUTE) return `${Math.round(seconds)} s`;
  if (seconds < HOUR) return `${amount(seconds / MINUTE)} min`;
  if (seconds < DAY) return `${amount(seconds / HOUR)} h`;
  return `${amount(seconds / DAY)} d`;
}

export function share(value: number): string {
  const tenths = Math.round(value * 1000) / 10;
  return `${Number.isInteger(tenths) ? tenths : tenths.toFixed(1)}%`;
}

export function outcomeTotal(counts: MetricCounts): number {
  return counts.learned + counts.late + counts.duplicate + counts.unattributed + counts.invalid;
}

export function metricFacts(metric: MetricDetail): Record<string, FactValue | undefined> {
  const { arrival, counts } = metric.health;
  const outcomes = outcomeTotal(counts);
  return {
    window: { value: windowLabel(metric.window_seconds), caption: metricTypeLabel(metric.type).toLowerCase() },
    halfArrive: arrival.half_seconds === null ? undefined : shortSpan(arrival.half_seconds),
    mostArrive: arrival.p99_seconds === null ? undefined : shortSpan(arrival.p99_seconds),
    learnedFrom: outcomes > 0 ? share(counts.learned / outcomes) : undefined,
  };
}

export function arrivesLine(metric: MetricDetail): string {
  const { half_seconds: half, p99_seconds: most } = metric.health.arrival;
  if (half === null || most === null) return "—";
  return `half by ${shortSpan(half)} · 99% by ${shortSpan(most)}`;
}

export function windowSentence(seconds: number): string {
  return `${windowLabel(seconds)}. A decision with no outcome by then is sealed with 0; outcomes after it are late and teach nothing.`;
}

function windowAdjective(seconds: number): string {
  return windowLabel(seconds).replace(/ (\w+?)s?$/, "-$1");
}

export type HealthProblem = keyof Omit<MetricCounts, "learned">;

export const PROBLEMS: { key: HealthProblem; label: string; hint: string }[] = [
  { key: "invalid", label: "Invalid", hint: "Refused: a value the metric can't take, or a decisions token that didn't verify." },
  {
    key: "unattributed",
    label: "Unattributed",
    hint: "Tracked with no matching decision: the unit ids may not match the ones sent with select.",
  },
  { key: "late", label: "Late", hint: "After the window: it may be too short for how long the result takes." },
  { key: "duplicate", label: "Duplicate", hint: "Sent twice or both ways, and learned once. Nothing to fix." },
];

export type HealthRead = {
  outcomes: number;
  lead: string;
  problems: { key: HealthProblem; label: string; hint: string; count: number }[];
};

export function healthRead(counts: MetricCounts): HealthRead | null {
  const outcomes = outcomeTotal(counts);
  if (outcomes === 0) return null;
  const taught = counts.learned === 1 ? "outcome taught" : "outcomes taught";
  return {
    outcomes,
    lead: `${share(counts.learned / outcomes)} learned: ${counts.learned.toLocaleString("en")} ${taught} the loops.`,
    problems: PROBLEMS.map((problem) => ({ ...problem, count: counts[problem.key] })).filter((problem) => problem.count > 0),
  };
}

const DECIDING: MetricLoop["state"][] = ["live", "paused", "committed"];

export function deciding(loops: MetricLoop[]): MetricLoop[] {
  return loops.filter((loop) => DECIDING.includes(loop.state));
}

function drafts(loops: MetricLoop[]): MetricLoop[] {
  return loops.filter((loop) => loop.state === "draft");
}

export function names(loops: MetricLoop[]): string {
  const all = loops.map((loop) => loop.name);
  if (all.length < 2) return all.join("");
  return `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`;
}

const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

function loopCount(count: number): string {
  return `${NUMBERS[count] ?? count} loop${count === 1 ? "" : "s"}`;
}

export const SEMANTIC_CHOICES: { value: SemanticChange; label: string; hint: (minor: string) => string }[] = [
  { value: "reword", label: "The description", hint: () => "A clearer description of the same measure." },
  {
    value: "same",
    label: "How the code sends it",
    hint: (minor) => `The same measure, sent from different code. Every loop serves ${minor} now.`,
  },
  {
    value: "new",
    label: "What it measures",
    hint: () => "Something new is measured. Each loop using it starts a new cycle.",
  },
];

export type LoopConsequence = { loop: MetricLoop; line: string };

export type ChangeConsequence = {
  title: string;
  body: string;
  loops: LoopConsequence[];
  action: string;
};

const NEW_CYCLE: Partial<Record<MetricLoop["state"], string>> = {
  live: "A new cycle learns from scratch: users see the options evenly again, then the best more often.",
  committed: "A new cycle starts and it stays committed: users keep seeing the option it committed to.",
  paused: "A new cycle starts and it stays paused: nobody sees it until it's resumed.",
};

export function semanticConsequence(
  choice: SemanticChange,
  metric: Pick<MetricDetail, "version">,
  loops: MetricLoop[],
): ChangeConsequence {
  if (choice === "reword") {
    return {
      title: "A new description makes no version.",
      body: "Agents and the history read the new description. Loops, their learning and their users don't change.",
      loops: [],
      action: "Save",
    };
  }

  if (choice === "same") {
    const version = nextVersion(metric.version, "minor");
    const keep = deciding(loops);
    const waiting = drafts(loops);
    const kept =
      keep.length === 0
        ? []
        : keep.length === 1
          ? [`${names(keep)} keeps its cycle and what it's learned; outcomes from now count under ${version}.`]
          : [`${names(keep)} keep their cycles and what they've learned; outcomes from now count under ${version}.`];
    const launching = waiting.length > 0 ? [`${names(waiting)} ${waiting.length === 1 ? "launches" : "launch"} on ${version}.`] : [];
    return {
      title: `Version ${version}: every loop serves it now.`,
      body: [...kept, ...launching, `Undo makes ${nextVersion(version, "minor")} with the old semantic.`].join(" "),
      loops: [],
      action: `Apply version ${version}`,
    };
  }

  const version = nextVersion(metric.version, "major");
  const starting = deciding(loops);
  return {
    title:
      starting.length > 0
        ? `Version ${version} starts a new cycle on ${loopCount(starting.length)}.`
        : `Version ${version} starts no cycle: no loop decides with it yet.`,
    body:
      starting.length > 0
        ? "The code already sends the new measure, so no loop keeps learning it under the old one. Undo is on the metric only, and doesn't end the new cycles."
        : "Loops that launch with it learn under the new measure from their first decision.",
    loops: loops.flatMap((loop): LoopConsequence[] => {
      if (loop.state === "draft") return [{ loop, line: `Launches on ${version}.` }];
      const line = NEW_CYCLE[loop.state];
      return line ? [{ loop, line }] : [];
    }),
    action: `Apply version ${version}`,
  };
}

export function windowConsequence(metric: Pick<MetricDetail, "version" | "window_seconds">, seconds: number): ChangeConsequence {
  const version = nextVersion(metric.version, "minor");
  const window = windowLabel(seconds);
  return {
    title: `Version ${version}: decisions from now wait ${window}.`,
    body: `Open decisions keep their ${windowLabel(metric.window_seconds)}, and no loop restarts. Outcomes after ${window} are late and teach nothing. When outcomes arrive starts again from ${version}, so its chart is empty until they do.`,
    loops: [],
    action: `Apply version ${version}`,
  };
}

export function windowWas(metric: MetricDetail): string {
  const { half_seconds: half, p99_seconds: most } = metric.health.arrival;
  const was = `was ${windowLabel(metric.window_seconds)}`;
  if (half === null || most === null) return was;
  return `${was} · half arrive by ${shortSpan(half)}, 99% by ${shortSpan(most)}`;
}

export type DeleteState =
  | { kind: "deletable" }
  | { kind: "draft"; loop: MetricLoop }
  | { kind: "stays"; loop: MetricLoop | null };

/** from what the list shows; a loop that ran with it in an earlier cycle only shows when Delete is refused */
export function deleteState(loops: MetricLoop[]): DeleteState {
  const launched = loops.find((loop) => loop.state !== "draft");
  if (launched) return { kind: "stays", loop: launched };
  const draft = loops.find((loop) => loop.state === "draft");
  return draft ? { kind: "draft", loop: draft } : { kind: "deletable" };
}

export function deleteLine(state: DeleteState, name: string): string {
  switch (state.kind) {
    case "deletable":
      return `No loop has used ${name}, so it can be deleted.`;
    case "draft":
      return `${state.loop.name}, a draft, uses ${name}. Choose another metric for it, and this one can be deleted.`;
    case "stays":
      return `${state.loop?.name ?? "A loop"} has learned from ${name}, so it stays. A metric can be deleted only while no loop has run with it.`;
  }
}

export const DELETE_CONSEQUENCE =
  "No loop has used it, so no learning is lost. Code that still sends it is refused: no metric has that name. Its entry stays in the workspace's history.";

export function nameLocked(loops: MetricLoop[]): boolean {
  return loops.some((loop) => loop.state !== "draft");
}

export type VersionEntry = {
  key: string;
  kind: "version" | "tick";
  at: number;
  current: boolean;
  title: string;
  meta: string;
  lines: string[];
  reason?: string;
};

function day(at: number): string {
  return format(at, "d MMM");
}

function atOf(at: string | null): number {
  return at ? Date.parse(at) : 0;
}

function versionLines(newer: MetricVersion, older: MetricVersion | undefined, type: MetricDetail["type"]): string[] {
  if (!older) {
    return [`Created: a ${metricTypeLabel(type).toLowerCase()}, ${windowAdjective(newer.window_seconds)} window, “${newer.semantic}”`];
  }
  const lines: string[] = [];
  const major = isMajor(newer.version, older.version);
  if (newer.semantic !== older.semantic) {
    lines.push(`${major ? "What it measures" : "How the code sends it"}: “${older.semantic}” → “${newer.semantic}”`);
  }
  if (newer.window_seconds !== older.window_seconds) {
    lines.push(`Window ${windowLabel(older.window_seconds)} → ${windowLabel(newer.window_seconds)}.`);
  }
  lines.push(major ? "Each loop using it started a new cycle." : "Every loop served it at once.");
  return lines;
}

function hasField(entry: ChangeEntry, field: string): boolean {
  return entry.diff.some((difference) => difference.field === field);
}

function tick(entry: ChangeEntry): VersionEntry | null {
  if (entry.kind !== "metric.update" || hasField(entry, "metric version") || entry.status !== "applied") return null;
  const who = actorName(actorOf(entry));
  const at = atOf(entry.at);
  const semantic = entry.diff.find((difference) => difference.field === "semantic");
  const name = entry.diff.find((difference) => difference.field === "name");
  const moved = semantic ?? name;
  if (!moved) return null;
  return {
    key: entry.id,
    kind: "tick",
    at,
    current: false,
    title: semantic ? `${who} changed the description` : `${who} renamed it`,
    meta: `${day(at)} · no new version`,
    lines: semantic ? [`“${semantic.after}”, was “${semantic.before}”`] : [`${name?.after}, was ${name?.before}`],
    reason: entry.reason ?? undefined,
  };
}

export function versionEntries(metric: Pick<MetricDetail, "type" | "versions">, changes: ChangeEntry[]): VersionEntry[] {
  const versions = metric.versions.map((version, index): VersionEntry => {
    const at = atOf(version.created_at);
    return {
      key: `version-${version.version}`,
      kind: "version",
      at,
      current: index === 0,
      title: `Version ${version.version}${index === 0 ? " · now" : ""}`,
      meta: `${day(at)} · ${version.created_by.name}`,
      lines: versionLines(version, metric.versions[index + 1], metric.type),
      reason: version.reason ?? undefined,
    };
  });
  const ticks = changes.flatMap((entry) => tick(entry) ?? []);
  return [...versions, ...ticks].sort((a, b) => b.at - a.at);
}
