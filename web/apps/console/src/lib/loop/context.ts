import type { ChangeDiff } from "@qbrix/ui/components/change";
import type { ContextProperty, ContextSchema, LoopContextRead } from "@/lib/api/types";
import { MAX_CONTEXT_DIM, schemaWidth } from "../api/types";

export type PropertyType = ContextProperty["type"];

export const PROPERTY_TYPES: { value: PropertyType; label: string }[] = [
  { value: "categorical", label: "Categorical" },
  { value: "numeric", label: "Numeric" },
  { value: "boolean", label: "Boolean" },
];

/** one property being declared: ticked properties only, an unticked one is no row */
export type ContextRow = {
  id: string;
  name: string;
  /** null until chosen, for a property the app sends but nobody declared */
  type: PropertyType | null;
  values: string[];
  min: string;
  max: string;
};

export type ContextRowErrors = { name?: string; type?: string; values?: string; range?: string; width?: string };

/** where an error that belongs to the whole context, not one row, is keyed */
export const WHOLE_CONTEXT = "context";

export type BuiltContext =
  | { context: ContextSchema | null; errors?: undefined }
  | { context?: undefined; errors: Record<string, ContextRowErrors> };

export function rowOf(property: ContextProperty): ContextRow {
  return {
    id: `context:${property.name}`,
    name: property.name,
    type: property.type,
    values: property.type === "categorical" ? [...property.values] : [],
    min: property.type === "numeric" ? String(property.min) : "",
    max: property.type === "numeric" ? String(property.max) : "",
  };
}

export function rowsOf(schema: ContextSchema | null): ContextRow[] {
  return (schema ?? []).map(rowOf);
}

/** a property the app sends, ticked: its type is still to be chosen */
export function sentRow(name: string): ContextRow {
  return { id: `context:${name}`, name, type: null, values: [], min: "", max: "" };
}

function number(text: string): number | null {
  if (!text.trim()) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** the schema the rows declare, or why it can't be declared yet. no rows declares none */
export function schemaOf(rows: ContextRow[]): BuiltContext {
  const errors: Record<string, ContextRowErrors> = {};
  const schema: ContextSchema = [];
  const names = rows.map((row) => row.name.trim());

  rows.forEach((row, at) => {
    const found: ContextRowErrors = {};
    const name = names[at];
    if (!name) found.name = "Every property needs a name.";
    else if (names.indexOf(name) !== at) found.name = "Another property has this name.";

    if (row.type === null) found.type = "Choose how the app sends it.";
    else if (row.type === "categorical") {
      const values = row.values.map((value) => value.trim()).filter(Boolean);
      if (values.length === 0) found.values = "Add the values the app sends.";
      else if (new Set(values).size !== values.length) found.values = "Each value once.";
      else if (name) schema.push({ type: "categorical", name, values });
    } else if (row.type === "numeric") {
      const min = number(row.min);
      const max = number(row.max);
      if (min === null || max === null) found.range = "Give the lowest and highest value.";
      else if (min >= max) found.range = "The lowest value must be below the highest.";
      else if (name) schema.push({ type: "numeric", name, min, max });
    } else if (name) schema.push({ type: "boolean", name });

    if (Object.keys(found).length > 0) errors[row.id] = found;
  });

  if (Object.keys(errors).length > 0) return { errors };
  if (schema.length > 0 && schemaWidth(schema) > MAX_CONTEXT_DIM) {
    return {
      errors: {
        [WHOLE_CONTEXT]: {
          width: `These properties need ${schemaWidth(schema)} slots, above the limit of ${MAX_CONTEXT_DIM}. Group values that behave alike, such as continent rather than country.`,
        },
      },
    };
  }
  return { context: schema.length > 0 ? schema : null };
}

/** what one ticked row declares, or null while it can't declare anything yet */
export function rowProperty(row: ContextRow): ContextProperty | null {
  return schemaOf([row]).context?.[0] ?? null;
}

/** a property as comparable text: the server and the form name its fields in different orders */
function canonical(property: ContextProperty): string {
  return JSON.stringify(property, Object.keys(property).sort());
}

export function sameProperty(a: ContextProperty | null, b: ContextProperty | null): boolean {
  return a !== null && b !== null && canonical(a) === canonical(b);
}

export function sameSchema(a: ContextSchema | null, b: ContextSchema | null): boolean {
  const left = a ?? [];
  const right = b ?? [];
  return left.length === right.length && left.every((property, at) => sameProperty(property, right[at]));
}

/** a property's values as a diff reads them */
function shape(property: ContextProperty): string {
  if (property.type === "categorical") return property.values.join(", ");
  if (property.type === "numeric") return `${property.min} – ${property.max}`;
  return "boolean";
}

/** one chip per property declared, dropped or redeclared */
export function contextDiff(before: ContextSchema | null, after: ContextSchema | null): ChangeDiff[] {
  const was = new Map((before ?? []).map((property) => [property.name, property]));
  const now = new Map((after ?? []).map((property) => [property.name, property]));
  const diff: ChangeDiff[] = [];
  for (const [name, property] of now) {
    const old = was.get(name);
    if (!old) diff.push({ field: "context", after: name });
    else if (!sameProperty(old, property)) diff.push({ field: name, before: shape(old), after: shape(property) });
  }
  for (const name of was.keys()) {
    if (!now.has(name)) diff.push({ field: "context", before: name });
  }
  return diff;
}

export type ReadTone = "ok" | "part" | "none";
export type PropertyRead = { text: string; tone: ReadTone };

const COUNT = new Intl.NumberFormat("en");

/** what the last day's decisions carried for a property; null when nothing is recorded, as on a draft */
export function readOf(name: string, declared: boolean, read: LoopContextRead | null | undefined): PropertyRead {
  if (!read) return { text: "nothing sent yet", tone: "none" };
  const property = read.properties.find((candidate) => candidate.name === name);
  const sent = read.undeclared.find((candidate) => candidate.name === name);
  const arrived = property?.arrived ?? sent?.arrived ?? 0;
  if (arrived === 0) return { text: "Not arriving", tone: "part" };
  if (!declared) return { text: `${COUNT.format(arrived)} · not declared`, tone: "none" };
  const unreadable = property ? property.arrived - property.readable : 0;
  return {
    text: unreadable > 0 ? `${COUNT.format(arrived)} · ${COUNT.format(unreadable)} unreadable` : COUNT.format(arrived),
    tone: "ok",
  };
}
