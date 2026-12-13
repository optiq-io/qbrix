import type { ChangeDiff } from "@qbrix/ui/components/change";
import type { Loop, LoopEditPart, LoopEditsBody, LoopEditsPlan } from "@/lib/api/types";
import {
  audienceLine,
  conditionsOf,
  rolloutLine,
  scheduleLine,
  type ConditionErrors,
  type ConditionRow,
  type Schedule,
} from "./delivery";
import { contextDiff, schemaOf, type ContextRow, type ContextRowErrors } from "./context";
import { engineChip, isVersionSwitch, versionLine } from "./engine";
import { isFilled, isKey, KEY_RULE, optionKeys, parseConfig, type OptionRow, type RowErrors } from "./new-loop";

export type EditTab = "brief" | "delivery";

export type StagedEdit =
  | { kind: "purpose"; purpose: string }
  | { kind: "owner"; owner: { id: string; name: string } }
  | { kind: "metric"; metric: { id: string; name: string } }
  | { kind: "option.add"; row: OptionRow }
  | { kind: "option.remove"; key: string; name: string }
  /** an existing option's key, or a staged new option's row id */
  | { kind: "fallback"; option: string }
  | { kind: "audience"; conditions: ConditionRow[] }
  | { kind: "rollout"; rollout: number }
  | { kind: "schedule"; schedule: Schedule }
  /** an engine spec, and the version it resolves to now */
  | { kind: "engine"; engine: string; version: string }
  /** the properties ticked, in order */
  | { kind: "context"; rows: ContextRow[] };

export type EditChoice = "apply" | "keep" | "discard";

export function editId(edit: StagedEdit): string {
  if (edit.kind === "option.add") return `option.add:${edit.row.id}`;
  if (edit.kind === "option.remove") return `option.remove:${edit.key}`;
  return edit.kind;
}

export function editPart(edit: StagedEdit): LoopEditPart {
  if (edit.kind === "purpose" || edit.kind === "owner") return "brief";
  if (edit.kind === "metric" || edit.kind === "option.add" || edit.kind === "option.remove" || edit.kind === "engine") return "cycle";
  if (edit.kind === "context") return "context";
  return "delivery";
}

const TAB: Record<StagedEdit["kind"], EditTab> = {
  purpose: "brief",
  owner: "brief",
  metric: "brief",
  "option.add": "brief",
  "option.remove": "brief",
  engine: "brief",
  context: "brief",
  fallback: "delivery",
  audience: "delivery",
  rollout: "delivery",
  schedule: "delivery",
};

export function editTab(edit: StagedEdit): EditTab {
  return TAB[edit.kind];
}

/** whether a tab shows staged edits: the fallback is the delivery's, but the brief chooses it among the options too */
export function stagedOn(tab: EditTab, edits: StagedEdit[]): boolean {
  return activeEdits(edits).some((edit) => editTab(edit) === tab || (tab === "brief" && edit.kind === "fallback"));
}

/** a new option row nobody has typed into yet isn't an edit */
export function activeEdits(edits: StagedEdit[]): StagedEdit[] {
  return edits.filter((edit) => edit.kind !== "option.add" || isFilled(edit.row));
}

function addedRows(edits: StagedEdit[]): OptionRow[] {
  return edits.flatMap((edit) => (edit.kind === "option.add" ? [edit.row] : []));
}

/** each option's key, new ones generated after the loop's own keys are taken, as the server does */
export function stagedKeys(loop: Pick<Loop, "options">, edits: StagedEdit[]): Map<string, string> {
  const existing: OptionRow[] = loop.options.map((option) => ({
    id: `existing:${option.key}`,
    name: option.name,
    key: option.key,
    config: "",
  }));
  return optionKeys([...existing, ...addedRows(edits).filter(isFilled)]);
}

export type EditErrors = Record<string, RowErrors & ConditionErrors & ContextRowErrors>;

export type BuiltEdits = { body: LoopEditsBody; errors?: undefined } | { body?: undefined; errors: EditErrors };

export function editsBody(loop: Pick<Loop, "options" | "context">, edits: StagedEdit[], reason?: string): BuiltEdits {
  const active = activeEdits(edits);
  const body: LoopEditsBody = {};
  const errors: EditErrors = {};
  const keys = stagedKeys(loop, active);

  for (const edit of active) {
    if (edit.kind === "purpose") body.brief = { ...body.brief, purpose: edit.purpose.trim() };
    if (edit.kind === "owner") body.brief = { ...body.brief, owner: edit.owner.id };
    if (edit.kind === "metric") body.cycle = { ...body.cycle, metric: edit.metric.id };
    if (edit.kind === "engine") body.cycle = { ...body.cycle, engine: edit.engine };
    if (edit.kind === "context") {
      const built = schemaOf(edit.rows);
      if (built.errors) Object.assign(errors, built.errors);
      else body.context = { context: built.context };
    }
    if (edit.kind === "fallback") body.delivery = { ...body.delivery, fallback: keys.get(edit.option) ?? edit.option };
    if (edit.kind === "rollout") body.delivery = { ...body.delivery, rollout: edit.rollout };
    if (edit.kind === "schedule") body.delivery = { ...body.delivery, schedule: edit.schedule };
    if (edit.kind === "audience") {
      const built = conditionsOf(edit.conditions, loop.context);
      if (built.audience) body.delivery = { ...body.delivery, audience: built.audience };
      else Object.assign(errors, built.errors);
    }
  }

  if (active.some((edit) => edit.kind === "option.add" || edit.kind === "option.remove")) {
    const removed = new Set(active.flatMap((edit) => (edit.kind === "option.remove" ? [edit.key] : [])));
    const options: NonNullable<NonNullable<LoopEditsBody["cycle"]>["options"]> = loop.options
      .filter((option) => !removed.has(option.key))
      .map((option) => ({ name: option.name, key: option.key, config: option.config }));
    const seen = new Set(loop.options.map((option) => option.key));
    for (const row of addedRows(active)) {
      const found: RowErrors = {};
      const key = keys.get(row.id) ?? "";
      const config = parseConfig(row.config);
      if (!row.name.trim()) found.name = "Every option needs a name.";
      if (key && !isKey(key)) found.key = KEY_RULE;
      else if (key && seen.has(key)) found.key = "Another option has this key.";
      if (config === null) found.config = 'Use a JSON object, like { "headline": "Pay in one tap" }.';
      seen.add(key);
      if (Object.keys(found).length > 0) errors[row.id] = found;
      else if (config) options.push({ name: row.name.trim(), key, config });
    }
    body.cycle = { ...body.cycle, options };
  }

  if (Object.keys(errors).length > 0) return { errors };
  if (reason?.trim()) body.reason = reason.trim();
  return { body };
}

export type EditLine = { verb: string; target?: string; diff: ChangeDiff[] };

function optionName(loop: Pick<Loop, "options">, edits: StagedEdit[], option: string): string {
  const added = addedRows(edits).find((row) => row.id === option);
  if (added) return added.name.trim();
  return loop.options.find((candidate) => candidate.key === option)?.name ?? option;
}

/** what a staged edit changes, read as a change does: verb, target, and its fields before → after */
export function editLine(
  loop: Pick<Loop, "purpose" | "owner" | "metric" | "options" | "fallback" | "delivery" | "context" | "engine" | "cycle">,
  edits: StagedEdit[],
  edit: StagedEdit,
): EditLine {
  switch (edit.kind) {
    case "purpose":
      return { verb: "Change purpose", diff: [{ field: "purpose", before: loop.purpose || "—", after: edit.purpose.trim() || "—" }] };
    case "owner":
      return { verb: "Change owner", diff: [{ field: "owner", before: loop.owner.name, after: edit.owner.name }] };
    case "metric":
      return { verb: "Change metric", diff: [{ field: "metric", before: loop.metric.name, after: edit.metric.name }] };
    case "option.add":
      return {
        verb: "Add option",
        target: edit.row.name.trim(),
        diff: [{ field: "options", after: stagedKeys(loop, edits).get(edit.row.id) ?? "" }],
      };
    case "option.remove":
      return { verb: "Remove option", target: edit.name, diff: [{ field: "options", before: edit.key }] };
    case "fallback":
      return {
        verb: "Change fallback",
        diff: [{ field: "fallback", before: optionName(loop, edits, loop.fallback), after: optionName(loop, edits, edit.option) }],
      };
    case "audience": {
      const built = conditionsOf(edit.conditions, loop.context);
      return {
        verb: "Change audience",
        diff: [{ field: "audience", before: audienceLine(loop.delivery.audience), after: built.audience ? audienceLine(built.audience) : "—" }],
      };
    }
    case "rollout":
      return {
        verb: "Change rollout",
        diff: [{ field: "rollout", before: rolloutLine(loop.delivery.rollout), after: rolloutLine(edit.rollout) }],
      };
    case "schedule":
      return {
        verb: "Change schedule",
        diff: [{ field: "schedule", before: scheduleLine(loop.delivery.schedule), after: scheduleLine(edit.schedule) }],
      };
    case "engine": {
      const cycle = loop.cycle;
      if (cycle && isVersionSwitch(cycle, edit.engine)) {
        return {
          verb: "Change engine version",
          diff: [
            {
              field: "engine version",
              before: versionLine(cycle.engine, cycle.engine_version),
              after: versionLine(edit.engine, cycle.engine_version),
            },
          ],
        };
      }
      return {
        verb: "Change engine",
        diff: [
          {
            field: "engine",
            before: engineChip(cycle?.engine ?? loop.engine, cycle?.engine_version),
            after: engineChip(edit.engine, edit.version),
          },
        ],
      };
    }
    case "context":
      return { verb: "Change context", diff: contextDiff(loop.context, schemaOf(edit.rows).context ?? null) };
  }
}

const KIND_WORDS: Record<string, string> = {
  "brief.update": "changes the brief",
  "delivery.update": "changes the delivery",
  "context.update": "changes the context",
  "engine.version": "changes the engine version",
};

export function capital(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/** the staged bar's line, from the kinds of change the apply makes */
export function planLine(plan: LoopEditsPlan, draft: boolean): string {
  if (draft) return "Changes the draft";
  const words = plan.changes.flatMap((change) => (KIND_WORDS[change.kind] ? [KIND_WORDS[change.kind]] : []));
  if (plan.cycle !== null) {
    const starts = `Starts cycle ${plan.cycle}`;
    return words.length === 0 ? `${starts}, which learns from scratch` : [starts, ...words].join(" · ");
  }
  if (words.length === 0) return "";
  return `${capital(words.join(" · "))}, and learning carries on`;
}

export type EditGroup = {
  key: "cycle" | "now";
  title: string;
  caption?: string;
  /** the anchor's mark: a ring for a cycle, a tick for what applies now */
  mark: "cycle" | "now";
};

/** where an edit lands when it applies: the cycle it starts, or now. a draft starts no cycle */
export function groupOf(
  loop: Pick<Loop, "state" | "cycle">,
  plan: LoopEditsPlan | undefined,
  edits: StagedEdit[],
  edit: StagedEdit,
): EditGroup["key"] {
  if (loop.state === "draft") return "now";
  // of the delivery, only the fallback rides in a cycle that starts
  if (edit.kind === "audience" || edit.kind === "rollout" || edit.kind === "schedule") return "now";
  const part = editPart(edit);
  if (plan) {
    const change = plan.changes.find((candidate) => candidate.parts.includes(part));
    // on an engine that learns from context, a context change starts a cycle of its own and can't be undone
    const starts = change?.kind === "cycle.start" || (change?.kind === "context.update" && !change.undoable);
    return starts ? "cycle" : "now";
  }
  if (edit.kind === "context") return loop.cycle?.context ? "cycle" : "now";
  const cycleEdits = activeEdits(edits).filter((candidate) => editPart(candidate) === "cycle");
  const switchesVersion = cycleEdits.length === 1 && versionSwitch(loop, cycleEdits[0]);
  if (part === "cycle") return switchesVersion ? "now" : "cycle";
  return edit.kind === "fallback" && cycleEdits.length > 0 && !switchesVersion ? "cycle" : "now";
}

/** an engine edit that only switches between following the major and staying on the minor the cycle runs */
function versionSwitch(loop: Pick<Loop, "cycle">, edit: StagedEdit): boolean {
  return edit.kind === "engine" && loop.cycle !== null && isVersionSwitch(loop.cycle, edit.engine);
}

export function editGroup(
  loop: Pick<Loop, "state" | "cycle">,
  plan: LoopEditsPlan | undefined,
  key: EditGroup["key"],
): EditGroup {
  if (key === "cycle") {
    const next = plan?.cycle ?? (loop.cycle?.number ?? 0) + 1;
    return {
      key,
      mark: "cycle",
      title: `Cycle ${next} starts`,
      caption: `Learns from scratch; cycle ${next - 1} stays readable. Can't be undone.`,
    };
  }
  const undoable = !plan || plan.changes.filter((change) => change.kind !== "cycle.start").every((change) => change.undoable);
  if (loop.state === "draft") {
    return {
      key,
      mark: "now",
      title: "Applies to the draft",
      caption: `Nothing starts a cycle on a draft.${undoable ? " Can be undone from History." : ""}`,
    };
  }
  return { key, mark: "now", title: "Applies now", caption: undoable ? "Can be undone from History." : undefined };
}

const PARTS: LoopEditPart[] = ["brief", "cycle", "delivery", "context"];

/** a refusal's detail starts with the part it refuses: "cycle: …" */
export function refusalPart(detail: string): LoopEditPart | null {
  const prefix = detail.split(":", 1)[0];
  return PARTS.find((part) => part === prefix) ?? null;
}

export function refusalText(detail: string): string {
  return capital(detail.trim()).replace(/([^.])$/, "$1.");
}
