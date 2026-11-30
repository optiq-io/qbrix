"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@qbrix/ui/components/toast";
import { routes } from "@/config/routes";
import { loops } from "@/lib/api/loops";
import { queryKeys } from "@/lib/api/query-keys";
import { ApiError, type Loop, type LoopEditsBody } from "@/lib/api/types";
import { activeEdits, editId, editsBody, type StagedEdit } from "@/lib/loop/edits";

type Store = {
  edits: StagedEdit[];
  stage: (edit: StagedEdit) => void;
  unstage: (...ids: string[]) => void;
  discardAll: () => void;
  /** an id for a new option row, unique for as long as the loop is open */
  newRowId: () => string;
};

const StagedEdits = createContext<Store | null>(null);

const LEAVE = "Leave this loop? Its staged edits are discarded.";

/** edits staged on any of a loop's tabs, kept while its tabs switch and dropped on leaving it */
export function StagedEditsProvider({ loopKey, children }: { loopKey: string; children: React.ReactNode }) {
  const [edits, setEdits] = useState<StagedEdit[]>([]);
  const rows = useRef(0);

  const stage = useCallback((edit: StagedEdit) => {
    const id = editId(edit);
    setEdits((current) => {
      const at = current.findIndex((candidate) => editId(candidate) === id);
      if (at === -1) return [...current, edit];
      return current.map((candidate, index) => (index === at ? edit : candidate));
    });
  }, []);
  const unstage = useCallback((...ids: string[]) => {
    setEdits((current) => current.filter((edit) => !ids.includes(editId(edit))));
  }, []);
  const discardAll = useCallback(() => setEdits([]), []);
  const newRowId = useCallback(() => `new-${(rows.current += 1)}`, []);

  useLeaveGuard(loopKey, activeEdits(edits).length > 0);

  const store = useMemo(() => ({ edits, stage, unstage, discardAll, newRowId }), [edits, stage, unstage, discardAll, newRowId]);
  return <StagedEdits.Provider value={store}>{children}</StagedEdits.Provider>;
}

export function useStagedEdits(): Store {
  const store = useContext(StagedEdits);
  if (!store) throw new Error("useStagedEdits must be used within a StagedEditsProvider");
  return store;
}

function useLeaveGuard(loopKey: string, staged: boolean) {
  useEffect(() => {
    if (!staged) return;
    const inside = routes.next.loop(encodeURIComponent(loopKey));
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    // the app router can't hold a navigation, so a link out of the loop is caught before it runs
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank") return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === inside || url.pathname.startsWith(`${inside}/`)) return;
      if (window.confirm(LEAVE)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [loopKey, staged]);
}

const REFUSED = new Set([400, 409]);

export type EditsCheck = ReturnType<typeof useEditsCheck>;

/** what applying `edits` would do, asked of the server whenever they change */
export function useEditsCheck(loop: Loop, edits: StagedEdit[], enabled = true) {
  const built = useMemo(() => editsBody(loop, edits), [loop, edits]);
  const body = built.body;
  const empty = !body || Object.keys(body).length === 0;
  const query = useQuery({
    queryKey: queryKeys.loops.editsCheck(loop.key, body ?? {}),
    queryFn: () => loops.checkEdits(loop.key, body as LoopEditsBody),
    enabled: enabled && !empty,
    retry: false,
    staleTime: 0,
    gcTime: 60_000,
    placeholderData: keepPreviousData,
  });
  const error = query.isError ? query.error : null;
  const refusal =
    error instanceof ApiError && REFUSED.has(error.status)
      ? error.detail
      : error
        ? "Couldn't check what these edits do. Try again in a moment."
        : undefined;
  return {
    errors: built.errors,
    empty,
    plan: query.isError || empty ? undefined : query.data,
    pending: !empty && query.isFetching,
    refusal,
  };
}

/** applies `edits`; the ones applied leave the store, along with any discarded alongside them */
export function useApplyEdits(loop: Loop) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { unstage } = useStagedEdits();

  return useMutation({
    mutationFn: ({ body }: { body: LoopEditsBody; drop: string[] }) => loops.edits(loop.key, body),
    onSuccess: (edited, { drop }) => {
      queryClient.setQueryData(queryKeys.loops.detail(loop.key), edited.loop);
      unstage(...drop);
      toast.success(
        edited.cycle !== null ? `Serving cycle ${edited.cycle} within ${edited.serving_within_seconds} s` : "Applied",
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.loops.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.pins.all });
    },
  });
}
