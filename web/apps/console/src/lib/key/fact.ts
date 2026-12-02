import { format, isSameYear } from "date-fns";
import type { Key } from "@/lib/api/types";

const MAX_LABEL = 40;
const JUST_NOW_MS = 60_000;

export function perEnvironment(keys: Key[]): { environment: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const key of keys) counts.set(key.environment, (counts.get(key.environment) ?? 0) + 1);
  return Array.from(counts, ([environment, count]) => ({ environment, count })).sort((a, b) => b.count - a.count);
}

function day(at: string, now: number): string {
  const when = Date.parse(at);
  return format(when, isSameYear(when, now) ? "d MMM" : "d MMM yyyy");
}

function recent(at: string, now: number): boolean {
  return now - Date.parse(at) < JUST_NOW_MS;
}

export function dated(key: Key, now: number): { main: string; under?: string } {
  if (!key.rotated_at) return { main: recent(key.created_at, now) ? "Just now" : day(key.created_at, now) };
  return {
    main: recent(key.rotated_at, now) ? "Rotated just now" : `Rotated ${day(key.rotated_at, now)}`,
    under: `Created ${day(key.created_at, now)}`,
  };
}

/** the server's rule, said under the field before it is sent: trimmed, 1 to 40 characters */
export function labelRefusal(value: string, field: "app" | "environment"): string | undefined {
  const length = Array.from(value.trim()).length;
  if (length >= 1 && length <= MAX_LABEL) return undefined;
  return `An ${field}'s name is 1 to ${MAX_LABEL} characters.`;
}
