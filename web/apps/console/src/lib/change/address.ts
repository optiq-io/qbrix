import { routes } from "../../config/routes";
import type { ChangeEntry } from "@/lib/api/types";

const GONE = new Set(["loop.delete", "metric.delete"]);

/** where an applied change on a loop or metric is read: opened at it in the loop's history or on the
    metric's page. null keeps it on its own page: waiting, declined, deleting what it touched, or on neither */
export function appliedAddress(entry: ChangeEntry): string | null {
  if (entry.status !== "applied" && entry.status !== "undone") return null;
  if (GONE.has(entry.kind)) return null;
  const at = `?change=${encodeURIComponent(entry.id)}`;
  const { type, key, name } = entry.target;
  if (type === "loop" && key) return `${routes.loopHistory(key)}${at}`;
  if (type === "metric" && name) return `${routes.metric(name)}${at}`;
  return null;
}
