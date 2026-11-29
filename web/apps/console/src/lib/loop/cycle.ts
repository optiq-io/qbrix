import { format, isSameDay, isSameMonth } from "date-fns";
import type { ChangeEntry, CycleStartBody, Loop, LoopCycleDetail, LoopResults } from "@/lib/api/types";
import { percent, signedPercent, span } from "./fact";
import { isFilled, isKey, KEY_RULE, optionKeys, parseConfig, type OptionRow, type RowErrors } from "./new-loop";

const DAY_MS = 24 * 60 * 60 * 1000;
const COUNT_WORD: Record<number, string> = { 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine" };
const COMPACT = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export function engineLabel(spec: string, version?: string): string {
  const [id] = spec.split(":");
  const name = id.charAt(0).toUpperCase() + id.slice(1);
  return version ? `${name} ${version}` : name;
}

export type CycleActions = { open: true } | { open: false; reason?: string };

export function cycleActions(loop: Pick<Loop, "state" | "paused_from">): CycleActions {
  if (loop.state === "live") return { open: true };
  if (loop.state === "paused") {
    return loop.paused_from === "committed"
      ? { open: false, reason: "Resume and reopen it first to start or reset a cycle" }
      : { open: true };
  }
  if (loop.state === "committed") return { open: false, reason: "Reopen it first to start or reset a cycle" };
  return { open: false };
}

export type CycleOptionRow = {
  key: string;
  name: string;
  share: string;
  /** of the bar's track, 0 to 1 */
  width: number;
  /** ink is the largest share, even when that option was dropped since */
  tone: "ink" | "viz-2" | "line";
  dropped: boolean;
};

export function cycleOptions(
  cycle: LoopCycleDetail,
  results: LoopResults | undefined,
  current: LoopCycleDetail | undefined,
): CycleOptionRow[] {
  const shares = new Map(results?.share?.options.map((option) => [option.key, option.share]) ?? []);
  const running = new Set(current?.options.map((option) => option.key) ?? []);
  const rows = cycle.options.map((option) => ({
    key: option.key,
    name: option.name,
    value: shares.get(option.key) ?? null,
    dropped: cycle.id !== current?.id && !running.has(option.key),
  }));
  rows.sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  const lead = rows[0]?.value === null ? undefined : rows[0];
  return rows.map(({ value, ...row }) => ({
    ...row,
    share: value === null ? "—" : percent(value),
    width: value ?? 0,
    tone: row.key === lead?.key ? "ink" : row.dropped ? "line" : "viz-2",
  }));
}

export type CycleFact = { label: string; value: string };

function sum(results: LoopResults | undefined, field: "decisions" | "waiting"): number {
  return results?.share?.options.reduce((total, option) => total + option[field], 0) ?? 0;
}

/** `next` is the cycle that ended this one; none when retiring ended it */
export function cycleFacts(cycle: LoopCycleDetail, results: LoopResults | undefined, next?: number): CycleFact[] {
  const lift = results?.lift;
  const vs =
    lift?.value === null || lift?.value === undefined
      ? "—"
      : lift.early
        ? `${signedPercent(lift.value)} · early`
        : signedPercent(lift.value);
  const facts: CycleFact[] = [
    { label: "vs even split", value: vs },
    { label: "Decisions", value: COMPACT.format(sum(results, "decisions")) },
  ];
  const waiting = sum(results, "waiting");
  if (!cycle.ended_at || waiting > 0) facts.push({ label: "Waiting to seal", value: waiting.toLocaleString("en") });
  if (cycle.ended_at) facts.push({ label: "Ended", value: next ? `by cycle ${next}` : "on retiring" });
  return facts;
}

function lasted(ms: number): string {
  if (ms < DAY_MS) return span(ms / 1000);
  const days = Math.round(ms / DAY_MS);
  return `${days} ${days === 1 ? "day" : "days"}`;
}

export function cycleDates(cycle: Pick<LoopCycleDetail, "started_at" | "ended_at">, now: number): string {
  if (!cycle.started_at) return "";
  const started = Date.parse(cycle.started_at);
  if (!cycle.ended_at) return `since ${format(started, "d MMM")} · ${lasted(now - started)}`;
  const ended = Date.parse(cycle.ended_at);
  if (isSameDay(started, ended)) return `${format(ended, "d MMM")} · ${lasted(ended - started)}`;
  const from = isSameMonth(started, ended) ? format(started, "d") : format(started, "d MMM");
  return `${from} – ${format(ended, "d MMM")} · ${lasted(ended - started)}`;
}

function cycleNumberAfter(entry: ChangeEntry): number | null {
  const after = entry.diff.find((change) => change.field === "cycle")?.after;
  return after ? Number(after) : null;
}

/** the cycle a change belongs to: the one it started, which its diff names, or the one running when it was made */
export function cycleOf<C extends Pick<LoopCycleDetail, "number" | "started_at" | "ended_at">>(
  cycles: C[],
  entry: ChangeEntry,
): C | undefined {
  const number = cycleNumberAfter(entry);
  if (number !== null) return cycles.find((candidate) => candidate.number === number);
  if (!entry.at) return undefined;
  const at = Date.parse(entry.at);
  return cycles.find(
    (candidate) =>
      candidate.started_at &&
      Date.parse(candidate.started_at) <= at &&
      (!candidate.ended_at || at < Date.parse(candidate.ended_at)),
  );
}

/** each cycle's changes, newest first. a change that starts a cycle names it in its diff; the
    rest fall in the cycle running when they were made. `complete` is false when older changes
    weren't fetched: a cycle that began before the oldest one gets no story rather than part of one */
export function cycleStories(
  cycles: LoopCycleDetail[],
  changes: ChangeEntry[],
  complete: boolean,
): Map<string, ChangeEntry[]> {
  const oldest = changes.at(-1)?.at;
  const told = cycles.filter(
    (cycle) => complete || (cycle.started_at && oldest && Date.parse(cycle.started_at) >= Date.parse(oldest)),
  );
  const stories = new Map<string, ChangeEntry[]>(told.map((cycle) => [cycle.id, []]));
  for (const entry of changes) {
    const cycle = cycleOf(told, entry);
    if (cycle) stories.get(cycle.id)?.push(entry);
  }
  return stories;
}

export type NextCycleRow = OptionRow & { existing: boolean; dropped: boolean };

export function nextCycleRows(loop: Pick<Loop, "options">): NextCycleRow[] {
  return loop.options.map((option) => ({
    id: option.id,
    name: option.name,
    key: option.key,
    config: JSON.stringify(option.config),
    existing: true,
    dropped: false,
  }));
}

export type StartDraft = {
  rows: NextCycleRow[];
  engine: string;
  /** an option's key; null keeps the loop's fallback */
  fallback: string | null;
};

export type StartErrors = { form?: string; options?: string; fallback?: string; rows?: Record<string, RowErrors> };

function kept(rows: NextCycleRow[]): NextCycleRow[] {
  return rows.filter((row) => !row.dropped && (row.existing || isFilled(row)));
}

export function nextFallback(draft: StartDraft, loop: Pick<Loop, "fallback">): string | null {
  const keys = optionKeys(draft.rows);
  const keptKeys = new Set(kept(draft.rows).map((row) => keys.get(row.id)));
  if (draft.fallback !== null && keptKeys.has(draft.fallback)) return draft.fallback;
  return keptKeys.has(loop.fallback) ? loop.fallback : null;
}

export function droppedFallback(draft: StartDraft, loop: Pick<Loop, "fallback" | "options">, next: number): string | null {
  const row = draft.rows.find((candidate) => candidate.existing && candidate.key === loop.fallback);
  if (!row?.dropped) return null;
  return `${row.name} is dropped, so cycle ${next} needs another fallback.`;
}

export type ValidatedStart = { errors: StartErrors; body?: undefined } | { errors?: undefined; body: CycleStartBody };

export function startCycleBody(
  draft: StartDraft,
  loop: Pick<Loop, "fallback" | "options" | "cycle">,
  reason: string,
): ValidatedStart {
  const errors: StartErrors = {};
  const next = (loop.cycle?.number ?? 0) + 1;
  const keys = optionKeys(draft.rows);
  const rows = kept(draft.rows);
  const optionsChanged = draft.rows.some((row) => row.dropped || (!row.existing && isFilled(row)));
  const engineChanged = draft.engine !== loop.cycle?.engine;

  if (!optionsChanged && !engineChanged) {
    return { errors: { form: "Change an option or the engine, or reset the cycle." } };
  }
  if (rows.length < 2) errors.options = "A cycle needs at least two options.";

  const seen = new Set<string>();
  const rowErrors: Record<string, RowErrors> = {};
  const options: NonNullable<CycleStartBody["options"]> = [];
  for (const row of rows) {
    const found: RowErrors = {};
    const key = keys.get(row.id) ?? "";
    const config = parseConfig(row.config);
    if (!row.name.trim()) found.name = "Every option needs a name.";
    if (key && !isKey(key)) found.key = KEY_RULE;
    else if (key && seen.has(key)) found.key = "Two options have this key.";
    if (config === null) found.config = 'Use a JSON object, like { "headline": "Pay in one tap" }.';
    seen.add(key);
    if (Object.keys(found).length > 0) rowErrors[row.id] = found;
    else if (config) options.push({ name: row.name.trim(), key, config });
  }
  if (Object.keys(rowErrors).length > 0) errors.rows = rowErrors;

  const fallback = nextFallback(draft, loop);
  if (fallback === null) errors.fallback = droppedFallback(draft, loop, next) ?? "Choose the next cycle's fallback.";

  if (Object.keys(errors).length > 0) return { errors };

  return {
    body: {
      ...(optionsChanged ? { options } : {}),
      ...(engineChanged ? { engine: draft.engine } : {}),
      ...(fallback !== loop.fallback ? { fallback: fallback as string } : {}),
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    },
  };
}

function theOptions(count: number): string {
  return `the ${COUNT_WORD[count] ?? count} options`;
}

export function startConsequence({
  current,
  count,
  fallback,
  engine,
}: {
  current: number;
  count: number;
  /** the fallback's name when it changes */
  fallback?: string;
  /** the engine's label when it changes */
  engine?: string;
}): { title: string; body: string } {
  const decided = engine ? `, decided by ${engine}` : "";
  const outside = fallback ? `, and anyone outside the delivery gets ${fallback}, the new fallback` : "";
  return {
    title: `Starting cycle ${current + 1} learns from scratch.`,
    body: `Cycle ${current} ends now and stays readable with its shares and lift. Calls get ${theOptions(count)} at an even split${decided}${outside}. Nothing undoes a new cycle.`,
  };
}

export function resetConsequence(current: number): { title: string; body: string } {
  return {
    title: `Resetting starts cycle ${current + 1} with the same options, engine and fallback.`,
    body: `Cycle ${current + 1} learns from scratch, so traffic goes back to an even split. Cycle ${current} ends now and stays readable with its shares and lift. Nothing undoes a reset.`,
  };
}
