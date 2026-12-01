"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useUndo } from "@/components/next/change/use-undo";
import { changes } from "@/lib/api/changes";
import { queryKeys } from "@/lib/api/query-keys";
import type { ChangeEntry, MetricDetail } from "@/lib/api/types";

function isOn(entry: ChangeEntry, metric: MetricDetail): boolean {
  return entry.target.type === "metric" && (entry.target.id === metric.id || entry.target.name === metric.name);
}

export function useMetricChange({
  metric,
  entries,
  addressed,
}: {
  metric: MetricDetail | undefined;
  entries: ChangeEntry[];
  addressed: string | null;
}) {
  const pathname = usePathname();
  const [reason, setReason] = useState("");
  // a folded row stands for several changes, and the address names one of them
  const loaded = addressed ? entries.find((entry) => entry.id === addressed && entry.count === 1) : undefined;
  const direct = useQuery({
    queryKey: queryKeys.changes.detail(addressed ?? ""),
    queryFn: () => changes.get(addressed ?? ""),
    enabled: Boolean(addressed) && !loaded,
    retry: false,
  });
  const found = loaded ?? direct.data;
  const entry = found && metric && isOn(found, metric) ? found : undefined;

  useEffect(() => setReason(""), [addressed]);

  const { undo, pending, refusalFor } = useUndo({ onUndone: () => setReason("") });

  const go = (id: string | null) =>
    window.history.replaceState(null, "", id ? `${pathname}?change=${encodeURIComponent(id)}` : pathname);

  return {
    entry,
    reason,
    pending,
    refusal: entry ? refusalFor(entry.id) : null,
    setReason,
    open: (id: string) => go(id),
    close: () => go(null),
    undo: () => entry && undo(entry.id, reason.trim() || undefined),
  };
}
