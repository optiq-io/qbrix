import type { ChangeDiff } from "@qbrix/ui/next/change";
import type { Loop, LoopEditPart, LoopEditsBody, LoopEditsPlan } from "@/lib/api/types";
import { isFilled, isKey, KEY_RULE, optionKeys, parseConfig, type OptionRow, type RowErrors } from "./new-loop";

export type EditTab = "brief";

export type StagedEdit =
  | { kind: "purpose"; purpose: string }
  | { kind: "owner"; owner: { id: string; name: string } }
  | { kind: "metric"; metric: { id: string; name: string } }
  | { kind: "option.add"; row: OptionRow }
  | { kind: "option.remove"; key: string; name: string }
  /** an existing option's key, or a staged new option's row id */
  | { kind: "fallback"; option: string };

export type EditChoice = "apply" | "keep" | "discard";

export function editId(edit: StagedEdit): string {
  if (edit.kind === "option.add") return `option.add:${edit.row.id}`;
  if (edit.kind === "option.remove") return `option.remove:${edit.key}`;
  return edit.kind;
}

export function editPart(edit: StagedEdit): LoopEditPart {
  if (edit.kind === "purpose" || edit.kind === "owner") return "brief";
  if (edit.kind === "fallback") return "delivery";
  return "cycle";
}

const TAB: Record<StagedEdit["kind"], EditTab> = {
  purpose: "brief",
  owner: "brief",
  metric: "brief",
  "option.add": "brief",
  "option.remove": "brief",
  fallback: "brief",
};

/** the tab an edit was made on: the fallback is the delivery's, but it is chosen among the options */
export function editTab(edit: StagedEdit): EditTab {
  return TAB[edit.kind];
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

export type EditErrors = Record<string, RowErrors>;

export type BuiltEdits = { body: LoopEditsBody; errors?: undefined } | { body?: undefined; errors: EditErrors };

export function editsBody(loop: Pick<Loop, "options">, edits: StagedEdit[], reason?: string): BuiltEdits {
  const active = activeEdits(edits);
  const body: LoopEditsBody = {};
  const errors: EditErrors = {};
  const keys = stagedKeys(loop, active);

  for (const edit of active) {
    if (edit.kind === "purpose") body.brief = { ...body.brief, purpose: edit.purpose.trim() };
    if (edit.kind === "owner") body.brief = { ...body.brief, owner: edit.owner.id };
    if (edit.kind === "metric") body.cycle = { ...body.cycle, metric: edit.metric.id };
    if (edit.kind === "fallback") body.delivery = { fallback: keys.get(edit.option) ?? edit.option };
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
  loop: Pick<Loop, "purpose" | "owner" | "metric" | "options" | "fallback">,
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
  }
}

const KIND_WORDS: Record<string, string> = {
  "brief.update": "changes the brief",
  "delivery.update": "changes the delivery",
  "context.update": "changes the context",
};

function capital(text: string): string {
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
  const part = editPart(edit);
  if (plan) return plan.changes.find((change) => change.parts.includes(part))?.kind === "cycle.start" ? "cycle" : "now";
  const cycleStarts = activeEdits(edits).some((candidate) => editPart(candidate) === "cycle");
  return part === "cycle" || (cycleStarts && edit.kind === "fallback") ? "cycle" : "now";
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
