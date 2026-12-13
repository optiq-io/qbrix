import type { ChangeData } from "@qbrix/ui/components/change";
import { routes } from "@/config/routes";
import type { ChangeEntry, User } from "@/lib/api/types";
import { toChangePage } from "@/lib/change/answer";

export function pageData(entry: ChangeEntry, user: User | null, now: number): ChangeData {
  const page = toChangePage(entry, user, now);
  const { type, key } = entry.target;
  if (type !== "loop" || !key) return page;
  return { ...page, target: { ...page.target, href: routes.loop(key) } };
}
