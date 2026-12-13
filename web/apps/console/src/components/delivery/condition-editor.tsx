"use client";

import { useId, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button, IconButton } from "@qbrix/ui/components/button";
import type { ContextSchema, DeliveryOperator } from "@/lib/api/types";
import {
  MAX_CONDITIONS,
  OPERATOR_LABEL,
  OPERATORS,
  takesList,
  type ConditionErrors,
  type ConditionRow,
} from "@/lib/loop/delivery";
import { RuleLine } from "./rule";
import { Token, TokenInput, TokenSelect } from "./token";

const CHOICES = OPERATORS.map((operator) => ({ value: operator, label: OPERATOR_LABEL[operator] }));

/** the audience as conditions that must all hold; a new condition stays local until something is typed into it */
export function ConditionEditor({
  rows,
  context,
  errors,
  staged,
  newRowId,
  onChange,
}: {
  rows: ConditionRow[];
  context: ContextSchema | null;
  errors: Record<string, ConditionErrors>;
  staged: boolean;
  newRowId: () => string;
  onChange: (rows: ConditionRow[]) => void;
}) {
  const [pending, setPending] = useState<ConditionRow | null>(null);
  const suggestions = useId();
  const shown = pending ? [...rows, pending] : rows;

  const edit = (row: ConditionRow, patch: Partial<ConditionRow>) => {
    const next = { ...row, ...patch };
    if (pending?.id === row.id) {
      setPending(null);
      onChange([...rows, next]);
    } else onChange(rows.map((candidate) => (candidate.id === row.id ? next : candidate)));
  };
  const remove = (row: ConditionRow) => {
    if (pending?.id === row.id) setPending(null);
    else onChange(rows.filter((candidate) => candidate.id !== row.id));
  };

  return (
    <div className="flex flex-col gap-2">
      {shown.length === 0 && <RuleLine>Everyone</RuleLine>}
      {shown.map((row, at) => {
        const found = errors[row.id];
        return (
          <div key={row.id} className="flex flex-col gap-1">
            <RuleLine>
              <span>{at === 0 ? "Visitors where" : "and"}</span>
              <TokenInput
                mono
                label={`Condition ${at + 1} property`}
                placeholder="property"
                list={suggestions}
                autoFocus={row.id === pending?.id}
                value={row.property}
                invalid={Boolean(found?.property)}
                onChange={(event) => edit(row, { property: event.target.value })}
              />
              <TokenSelect<DeliveryOperator>
                label={`Condition ${at + 1} operator`}
                value={row.operator}
                choices={CHOICES}
                onChange={(operator) => edit(row, { operator })}
              />
              <TokenInput
                label={`Condition ${at + 1} value`}
                tone={staged ? "staged" : "plain"}
                placeholder={takesList(row.operator) ? "NL, DE, BE" : "value"}
                value={row.value}
                invalid={Boolean(found?.value)}
                onChange={(event) => edit(row, { value: event.target.value })}
              />
              <IconButton aria-label={`Remove condition ${at + 1}`} onClick={() => remove(row)} className="size-6 text-n-text-3">
                <X size={12} />
              </IconButton>
            </RuleLine>
            {found && (
              <p role="alert" className="n-meta text-n-no-fg">
                {[found.property, found.value].filter(Boolean).join(" ")}
              </p>
            )}
          </div>
        );
      })}
      {shown.length < MAX_CONDITIONS && (
        <Button
          variant="quiet"
          size="sm"
          className="-ml-2 self-start text-n-text-3"
          onClick={() => setPending({ id: newRowId(), property: "", operator: "is", value: "" })}
          disabled={pending !== null}
        >
          <Plus size={13} />
          Add condition
        </Button>
      )}
      {context && context.length > 0 && (
        <datalist id={suggestions}>
          {context.map((property) => (
            <option key={property.name} value={property.name} />
          ))}
        </datalist>
      )}
    </div>
  );
}

/** the audience as it reads to someone who can't change it */
export function ConditionList({ rows, staged }: { rows: ConditionRow[]; staged: boolean }) {
  if (rows.length === 0) return <RuleLine>Everyone</RuleLine>;
  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, at) => (
        <RuleLine key={row.id}>
          <span>{at === 0 ? "Visitors where" : "and"}</span>
          <Token mono>{row.property}</Token>
          <span>{OPERATOR_LABEL[row.operator]}</span>
          <Token tone={staged ? "staged" : "plain"}>{row.value}</Token>
        </RuleLine>
      ))}
    </div>
  );
}
