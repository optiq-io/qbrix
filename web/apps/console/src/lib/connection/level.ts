import type { AutonomyLevel, ConnectionLevel } from "@/lib/api/types";

export const LEVEL_LABEL: Record<AutonomyLevel, string> = {
  own: "On its own",
  notify: "Tells you",
  ask: "Asks first",
};

export const LEVELS: AutonomyLevel[] = ["own", "notify", "ask"];

type KindSpec = { kind: string; label: string; doing: string; caption?: string };

const GROUPS: { name: string; kinds: KindSpec[] }[] = [
  {
    name: "Loops",
    kinds: [
      { kind: "loop.create", label: "Create a draft loop", doing: "create loops" },
      { kind: "loop.rename", label: "Rename a loop", doing: "rename loops" },
      { kind: "brief.update", label: "Edit the brief", doing: "change briefs" },
      {
        kind: "context.update",
        label: "Declare the context",
        doing: "change context",
        caption: "Asks at least as Start a cycle does when it starts one",
      },
      { kind: "delivery.update", label: "Change delivery", doing: "change delivery" },
      { kind: "engine.version", label: "Change the engine version", doing: "change engine versions" },
      { kind: "loop.launch", label: "Launch a loop", doing: "launch loops" },
      { kind: "loop.pause", label: "Pause a loop", doing: "pause loops" },
      { kind: "loop.resume", label: "Resume a loop", doing: "resume loops" },
      { kind: "loop.commit", label: "Commit a loop", doing: "commit loops" },
      { kind: "loop.reopen", label: "Reopen a loop", doing: "reopen loops" },
      { kind: "loop.retire", label: "Retire a loop", doing: "retire loops" },
    ],
  },
  {
    name: "Cycles",
    kinds: [
      { kind: "cycle.start", label: "Start a cycle", doing: "start cycles" },
      { kind: "cycle.reset", label: "Reset a cycle", doing: "reset cycles" },
      { kind: "cycle.control", label: "Use cycle controls", doing: "use cycle controls" },
    ],
  },
  {
    name: "Metrics",
    kinds: [
      { kind: "metric.create", label: "Create a metric", doing: "create metrics" },
      { kind: "metric.update", label: "Change a metric's window or semantic", doing: "change metrics" },
      { kind: "metric.delete", label: "Delete an unused metric", doing: "delete metrics" },
    ],
  },
  {
    name: "Notes",
    kinds: [{ kind: "note.add", label: "Add a note", doing: "add notes" }],
  },
];

const SPECS = new Map(GROUPS.flatMap((group) => group.kinds).map((spec, at) => [spec.kind, { ...spec, at }]));

export function kindLabel(kind: string): string {
  return SPECS.get(kind)?.label ?? kind;
}

export function kindCaption(kind: string): string | undefined {
  return SPECS.get(kind)?.caption;
}

export function kindDoing(kind: string): string | undefined {
  return SPECS.get(kind)?.doing;
}

function order(kind: string): number {
  return SPECS.get(kind)?.at ?? SPECS.size;
}

function lower(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

export function levelWord(level: AutonomyLevel): string {
  return lower(LEVEL_LABEL[level]);
}

/** the rows the api serves, in the groups and order the console shows; a kind it doesn't know yet trails under Other */
export function groupLevels<T extends { kind: string }>(rows: T[]): { name: string; rows: T[] }[] {
  const known = new Set(SPECS.keys());
  const groups = GROUPS.map((group) => ({
    name: group.name,
    rows: group.kinds.flatMap((spec) => rows.filter((row) => row.kind === spec.kind)),
  }));
  const other = rows.filter((row) => !known.has(row.kind));
  if (other.length > 0) groups.push({ name: "Other", rows: other });
  return groups.filter((group) => group.rows.length > 0);
}

export type StagedLevels = Record<string, AutonomyLevel>;

export function stage(rows: ConnectionLevel[], staged: StagedLevels, kind: string, level: AutonomyLevel): StagedLevels {
  const current = rows.find((row) => row.kind === kind)?.level;
  const next = { ...staged, [kind]: level };
  if (current === level) delete next[kind];
  return next;
}

export function stageDefaults(rows: ConnectionLevel[]): StagedLevels {
  return Object.fromEntries(rows.filter((row) => row.level !== row.default).map((row) => [row.kind, row.default]));
}

export function offDefaults(rows: ConnectionLevel[], staged: StagedLevels): boolean {
  return rows.some((row) => (staged[row.kind] ?? row.level) !== row.default);
}

export function stagedLine(client: string, rows: ConnectionLevel[], staged: StagedLevels): string {
  const edits = Object.entries(staged).sort(([a], [b]) => order(a) - order(b));
  if (edits.length !== 1) {
    return edits.map(([kind, level]) => `${kindLabel(kind)} → ${levelWord(level)}`).join(" · ");
  }
  const [kind, level] = edits[0];
  const from = rows.find((row) => row.kind === kind)?.level;
  const head = from ? `${kindLabel(kind)}: ${levelWord(from)} → ${levelWord(level)}.` : `${kindLabel(kind)} → ${levelWord(level)}.`;
  const doing = kindDoing(kind);
  if (!doing) return head;
  const after: Record<AutonomyLevel, string> = {
    own: `${client} will ${doing} on its own.`,
    notify: `${client} will ${doing} on its own and tell you after.`,
    ask: `${client} will ask you first to ${doing}.`,
  };
  return `${head} ${after[level]}`;
}

export function levelsSummary(changed: ConnectionLevel[]): { value: string; detail?: string } {
  if (changed.length === 0) return { value: "Defaults" };
  const sorted = [...changed].sort((a, b) => order(a.kind) - order(b.kind));
  return {
    value: `${changed.length} changed`,
    detail: sorted.map((row) => `${kindLabel(row.kind)}: ${levelWord(row.level)}`).join(", "),
  };
}

export function consentList(kinds: string[]): string {
  const labels = [...kinds].sort((a, b) => order(a) - order(b)).map(kindLabel);
  return labels.map((label, at) => (at === 0 ? label : lower(label))).join(", ");
}
