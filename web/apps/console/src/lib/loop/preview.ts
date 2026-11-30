import type { DeliveryCondition, DeliveryOperator, Loop, LoopPreviewBody } from "@/lib/api/types";

/** one property of the request being previewed; a prefilled one keeps its name */
export type PreviewRow = { id: string; name: string; value: string; prefilled: boolean };

type Scalar = string | number | boolean;

/** operators a value can be read from so that the request holds the condition */
const HOLDS: Partial<Record<DeliveryOperator, (value: DeliveryCondition["value"]) => Scalar | undefined>> = {
  is: (value) => (Array.isArray(value) ? undefined : value),
  contains: (value) => (Array.isArray(value) ? undefined : value),
  gte: (value) => (Array.isArray(value) ? undefined : value),
  lte: (value) => (Array.isArray(value) ? undefined : value),
  in: (value) => (Array.isArray(value) ? value[0] : value),
};

const NUMBER = /^-?\d+(\.\d+)?$/;

function heldValue(audience: DeliveryCondition[], name: string): string | undefined {
  for (const condition of audience) {
    if (condition.property !== name) continue;
    const value = HOLDS[condition.operator]?.(condition.value);
    if (value !== undefined) return String(value);
  }
  return undefined;
}

function declaredValue(loop: Pick<Loop, "context">, name: string): string {
  const declared = loop.context?.find((property) => property.name === name);
  if (!declared) return "";
  if (declared.type === "categorical") return declared.values[0] ?? "";
  return declared.type === "boolean" ? "true" : String(declared.min);
}

/** the declared properties, then the audience's undeclared ones, each prefilled so
    the request falls inside the audience where one value can */
export function previewRows(loop: Pick<Loop, "context" | "delivery">): PreviewRow[] {
  const audience = loop.delivery.audience;
  const names = [...(loop.context ?? []).map((property) => property.name), ...audience.map((c) => c.property)];
  const constrained = new Set(audience.map((condition) => condition.property));
  return [...new Set(names)].map((name) => ({
    id: `property:${name}`,
    name,
    value: heldValue(audience, name) ?? (constrained.has(name) ? "" : declaredValue(loop, name)),
    prefilled: true,
  }));
}

type Kind = "numeric" | "boolean" | "text" | undefined;

function kindOf(loop: Pick<Loop, "context" | "delivery">, name: string): Kind {
  const declared = loop.context?.find((property) => property.name === name);
  if (declared) return declared.type === "categorical" ? "text" : declared.type;
  const condition = loop.delivery.audience.find((candidate) => candidate.property === name);
  const sample = Array.isArray(condition?.value) ? condition.value[0] : condition?.value;
  if (typeof sample === "number") return "numeric";
  if (typeof sample === "boolean") return "boolean";
  return sample === undefined ? undefined : "text";
}

/** a value that doesn't read as its type is sent as typed, so the answer shows it learned as its default */
function typed(raw: string, kind: Kind): Scalar {
  if (kind === "numeric") return NUMBER.test(raw) ? Number(raw) : raw;
  if (kind === "boolean" || kind === undefined) return raw === "true" ? true : raw === "false" ? false : raw;
  return raw;
}

/** what select would be sent: an empty value is a property the app doesn't send */
export function previewBody(unit: string, rows: PreviewRow[], loop: Pick<Loop, "context" | "delivery">): LoopPreviewBody {
  const properties: Record<string, Scalar> = {};
  for (const row of rows) {
    const name = row.name.trim();
    const value = row.value.trim();
    if (name && value) properties[name] = typed(value, kindOf(loop, name));
  }
  return { unit: unit.trim(), properties };
}
