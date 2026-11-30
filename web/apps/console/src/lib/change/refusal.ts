import { ApiError } from "../api/types";

const NOT_UNDOABLE = "CHANGE_NOT_UNDOABLE";
const NO_LONGER_APPLIES = "CHANGE_NO_LONGER_APPLIES";

export type Refusal = { kind: "moved"; laterId: string } | { kind: "refused"; detail: string };

export function refusalOf(error: unknown): Refusal | null {
  if (!(error instanceof ApiError) || error.code !== NOT_UNDOABLE) return null;
  const laterId = error.context?.later_change_id;
  if (typeof laterId === "string") return { kind: "moved", laterId };
  return { kind: "refused", detail: error.detail };
}

/** approving refused because the loop moved since it was asked: the change keeps waiting */
export type AnswerRefusal = { laterId: string | null; detail: string };

export function answerRefusalOf(error: unknown): AnswerRefusal | null {
  if (!(error instanceof ApiError) || error.code !== NO_LONGER_APPLIES) return null;
  const laterId = error.context?.later_change_id;
  return { laterId: typeof laterId === "string" ? laterId : null, detail: error.detail };
}

/** the proxy's reasons are lowercase, for logs and agents */
export function asSentence(reason: string): string {
  const text = reason.replace(/(^|\. )([a-z])/g, (_, start: string, letter: string) => start + letter.toUpperCase());
  return text.endsWith(".") ? text : `${text}.`;
}
