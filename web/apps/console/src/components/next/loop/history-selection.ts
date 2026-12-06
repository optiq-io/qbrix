"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useUndo } from "@/components/next/change/use-undo";
import { changes } from "@/lib/api/changes";
import { queryKeys } from "@/lib/api/query-keys";
import type { ChangeEntry, HistoryEntry, Loop, MentionEntry } from "@/lib/api/types";
import { historyAddress, type HistoryFilters, type HistoryOpen } from "@/lib/loop/history";

function isOn(entry: ChangeEntry, loop: Loop): boolean {
  return entry.target.type === "loop" && (entry.target.key === loop.key || entry.target.id === loop.id);
}

/** the entry open in the History tab's panel: the change the address names, if it's this loop's, or a mention
    on the pages read so far */
export function useHistorySelection({
  loop,
  entries,
  filters,
  addressed,
}: {
  loop: Loop;
  entries: HistoryEntry[];
  filters: HistoryFilters;
  addressed: HistoryOpen | null;
}) {
  const pathname = usePathname();
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState<{ id: string } | null>(null);

  const listed = addressed ? entries.find((entry) => entry.type === addressed.type && entry.id === addressed.id) : undefined;
  const changeId = addressed?.type === "change" ? addressed.id : null;
  const direct = useQuery({
    queryKey: queryKeys.changes.detail(changeId ?? ""),
    queryFn: () => changes.get(changeId ?? ""),
    enabled: Boolean(changeId) && !listed,
    retry: false,
  });
  const found = listed?.type === "change" ? listed : changeId ? direct.data : undefined;
  const change = found && isOn(found, loop) ? found : undefined;
  const mention: MentionEntry | undefined = listed?.type === "mention" ? listed : undefined;
  const selected = change?.id ?? mention?.id ?? null;

  useEffect(() => {
    setReason("");
    setConfirming((current) => (current?.id === changeId ? current : null));
  }, [changeId]);

  const { undo, pending, refusalFor, clearRefusal } = useUndo({ onUndone: () => setReason("") });

  const openFor = (id: string): HistoryOpen => ({
    type: entries.find((entry) => entry.id === id)?.type ?? "change",
    id,
  });
  const go = (open: HistoryOpen | null) => window.history.replaceState(null, "", historyAddress(pathname, filters, open));

  return {
    change,
    mention,
    selected,
    reason,
    confirming,
    pending,
    refusal: change ? refusalFor(change.id) : null,
    setReason,
    hrefFor: (changeId: string) => historyAddress(pathname, filters, { type: "change", id: changeId }),
    select: (id: string) => go(id === selected ? null : openFor(id)),
    open: (id: string) => go(openFor(id)),
    close: () => go(null),
    filter: (next: HistoryFilters) => window.history.pushState(null, "", historyAddress(pathname, next, null)),
    /** writes nothing: the panel commits it, as on the Changes page */
    confirmUndo: (changeId: string) => {
      if (changeId !== selected) go({ type: "change", id: changeId });
      clearRefusal();
      setConfirming({ id: changeId });
    },
    undo: () => change && undo(change.id, reason.trim() || undefined),
  };
}

export type HistorySelection = ReturnType<typeof useHistorySelection>;
