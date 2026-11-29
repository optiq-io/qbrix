"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useUndo } from "@/components/next/change/use-undo";
import { changes } from "@/lib/api/changes";
import { queryKeys } from "@/lib/api/query-keys";
import type { ChangeEntry, Loop } from "@/lib/api/types";
import { historyAddress, type HistoryFilters } from "@/lib/loop/history";

function isOn(entry: ChangeEntry, loop: Loop): boolean {
  return entry.target.type === "loop" && (entry.target.key === loop.key || entry.target.id === loop.id);
}

/** the change open in the History tab's panel: the one the address names, if it's this loop's */
export function useHistorySelection({
  loop,
  entries,
  filters,
  addressed,
}: {
  loop: Loop;
  entries: ChangeEntry[];
  filters: HistoryFilters;
  addressed: string | null;
}) {
  const pathname = usePathname();
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState<{ id: string } | null>(null);

  const loaded = addressed ? entries.find((entry) => entry.id === addressed) : undefined;
  const direct = useQuery({
    queryKey: queryKeys.changes.detail(addressed ?? ""),
    queryFn: () => changes.get(addressed ?? ""),
    enabled: Boolean(addressed) && !loaded,
    retry: false,
  });
  const found = loaded ?? direct.data;
  const entry = found && isOn(found, loop) ? found : undefined;

  useEffect(() => {
    setReason("");
    setConfirming((current) => (current?.id === addressed ? current : null));
  }, [addressed]);

  const { undo, pending, refusalFor, clearRefusal } = useUndo({ onUndone: () => setReason("") });

  const go = (change: string | null) => window.history.replaceState(null, "", historyAddress(pathname, filters, change));

  return {
    entry,
    selected: entry?.id ?? null,
    reason,
    confirming,
    pending,
    refusal: entry ? refusalFor(entry.id) : null,
    setReason,
    hrefFor: (id: string) => historyAddress(pathname, filters, id),
    select: (id: string) => go(id === addressed ? null : id),
    open: (id: string) => go(id),
    close: () => go(null),
    filter: (next: HistoryFilters) => window.history.pushState(null, "", historyAddress(pathname, next, null)),
    /** writes nothing: the panel commits it, as on the Changes page */
    confirmUndo: (id: string) => {
      if (id !== addressed) go(id);
      clearRefusal();
      setConfirming({ id });
    },
    undo: () => entry && undo(entry.id, reason.trim() || undefined),
  };
}

export type HistorySelection = ReturnType<typeof useHistorySelection>;
