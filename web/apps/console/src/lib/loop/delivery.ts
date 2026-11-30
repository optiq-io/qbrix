import { format, parseISO } from "date-fns";
import type { ContextSchema, DeliveryCondition, DeliveryOperator, LoopDelivery } from "@/lib/api/types";

export const MAX_CONDITIONS = 20;
export const MAX_LIST_VALUES = 100;

export const OPERATOR_LABEL: Record<DeliveryOperator, string> = {
  is: "is",
  is_not: "is not",
  in: "in",
  not_in: "not in",
  contains: "contains",
  not_contains: "doesn't contain",
  gt: "greater than",
  gte: "at least",
  lt: "less than",
  lte: "at most",
};

export const OPERATORS = Object.keys(OPERATOR_LABEL) as DeliveryOperator[];

const LISTS = new Set<DeliveryOperator>(["in", "not_in"]);
const COMPARISONS = new Set<DeliveryOperator>(["gt", "gte", "lt", "lte"]);

export function takesList(operator: DeliveryOperator): boolean {
  return LISTS.has(operator);
}

/** a condition as it is typed: the value is text until it is sent */
export type ConditionRow = { id: string; property: string; operator: DeliveryOperator; value: string };

export type Schedule = LoopDelivery["schedule"];

type Value = DeliveryCondition["value"];
type Scalar = string | number | boolean;

function text(value: Scalar): string {
  return String(value);
}

export function rowsOf(audience: DeliveryCondition[], id: (at: number) => string): ConditionRow[] {
  return audience.map((condition, at) => ({
    id: id(at),
    property: condition.property,
    operator: condition.operator,
    value: Array.isArray(condition.value) ? condition.value.map(text).join(", ") : text(condition.value),
  }));
}

type Kind = "numeric" | "boolean" | "text" | undefined;

function kindOf(context: ContextSchema | null, property: string): Kind {
  const declared = context?.find((candidate) => candidate.name === property);
  if (!declared) return undefined;
  return declared.type === "categorical" ? "text" : declared.type;
}

const NUMBER = /^-?\d+(\.\d+)?$/;

/** one typed value: a declared property keeps its type; an undeclared one is a number only where the operator compares */
function scalar(raw: string, operator: DeliveryOperator, kind: Kind): Scalar | null {
  if (kind === "numeric" || COMPARISONS.has(operator)) return NUMBER.test(raw) ? Number(raw) : null;
  if (kind === "boolean") return raw === "true" ? true : raw === "false" ? false : null;
  if (kind === undefined && (raw === "true" || raw === "false")) return raw === "true";
  return raw;
}

export type ConditionErrors = { property?: string; value?: string };

export type BuiltAudience =
  | { audience: DeliveryCondition[]; errors?: undefined }
  | { audience?: undefined; errors: Record<string, ConditionErrors> };

export function conditionsOf(rows: ConditionRow[], context: ContextSchema | null): BuiltAudience {
  const audience: DeliveryCondition[] = [];
  const errors: Record<string, ConditionErrors> = {};

  for (const row of rows) {
    const found: ConditionErrors = {};
    const property = row.property.trim();
    const kind = kindOf(context, property);
    let value: Value | null = null;
    if (!property) found.property = "Name the property.";

    if (takesList(row.operator)) {
      const items = row.value.split(",").map((item) => item.trim()).filter(Boolean);
      const typed = items.map((item) => scalar(item, row.operator, kind));
      if (items.length === 0) found.value = "Give at least one value, like NL, DE, BE.";
      else if (items.length > MAX_LIST_VALUES) found.value = `At most ${MAX_LIST_VALUES} values.`;
      else if (typed.some((item) => item === null)) found.value = invalid(kind, row.operator);
      else value = typed as Scalar[];
    } else {
      const raw = row.value.trim();
      const typed = raw ? scalar(raw, row.operator, kind) : null;
      if (!raw) found.value = "Give a value.";
      else if (typed === null) found.value = invalid(kind, row.operator);
      else value = typed;
    }

    if (Object.keys(found).length > 0) errors[row.id] = found;
    else if (value !== null) audience.push({ property, operator: row.operator, value });
  }

  return Object.keys(errors).length > 0 ? { errors } : { audience };
}

function invalid(kind: Kind, operator: DeliveryOperator): string {
  if (kind === "boolean") return "Use true or false.";
  return COMPARISONS.has(operator) || kind === "numeric" ? "Use a number." : "Give a value.";
}

function valueLine(value: Value): string {
  return Array.isArray(value) ? value.map(text).join(", ") : text(value);
}

export function conditionLine(condition: DeliveryCondition): string {
  return `${condition.property} ${OPERATOR_LABEL[condition.operator]} ${valueLine(condition.value)}`;
}

export function audienceLine(audience: DeliveryCondition[]): string {
  return audience.length === 0 ? "everyone" : audience.map(conditionLine).join(" and ");
}

export function rolloutLine(rollout: number): string {
  return `${rollout}%`;
}

export const ALWAYS: Schedule = { hours: null, starts_on: null, timezone: null };

export function isAlways(schedule: Schedule): boolean {
  return !schedule.hours && !schedule.starts_on;
}

export function startsOnLine(startsOn: string): string {
  return format(parseISO(startsOn), "d MMM yyyy");
}

export function scheduleLine(schedule: Schedule): string {
  if (isAlways(schedule)) return "always";
  const parts = [
    schedule.hours ? `${schedule.hours.start}–${schedule.hours.end}` : null,
    schedule.timezone,
    schedule.starts_on ? `from ${startsOnLine(schedule.starts_on)}` : null,
  ];
  return parts.filter(Boolean).join(" ");
}

export function sameAudience(a: DeliveryCondition[], b: DeliveryCondition[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** a schedule with no hours and no start date is always on, whatever its timezone */
export function sameSchedule(a: Schedule, b: Schedule): boolean {
  if (isAlways(a) && isAlways(b)) return true;
  return (
    a.hours?.start === b.hours?.start &&
    a.hours?.end === b.hours?.end &&
    a.starts_on === b.starts_on &&
    a.timezone === b.timezone
  );
}

export function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
