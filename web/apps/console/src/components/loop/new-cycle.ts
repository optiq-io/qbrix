"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@qbrix/ui/components/toast";
import { queryKeys } from "@/lib/api/query-keys";
import { ApiError, type LoopServing } from "@/lib/api/types";
import { useApiErrorToast } from "@/lib/api/use-api-error-toast";

const NOT_CYCLABLE = "LOOP_NOT_CYCLABLE";

export function useNewCycle<Body>({
  loopKey,
  send,
  onDone,
  onInvalid,
}: {
  loopKey: string;
  send: (body: Body) => Promise<LoopServing>;
  onDone: () => void;
  /** a refusal the form can place; true when it did */
  onInvalid?: (error: ApiError) => boolean;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const showError = useApiErrorToast();

  return useMutation({
    mutationFn: send,
    onSuccess: ({ loop, serving_within_seconds: seconds }) => {
      queryClient.setQueryData(queryKeys.loops.detail(loopKey), loop);
      toast.success(`Serving cycle ${loop.cycle?.number} within ${seconds} s`);
      onDone();
    },
    // replaces the global toast, so every refusal the form doesn't place has to show it here
    onError: (error) => {
      if (error instanceof ApiError && onInvalid?.(error)) return;
      showError(error);
      if (error instanceof ApiError && error.code === NOT_CYCLABLE) onDone();
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.loops.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.pins.all });
    },
  });
}
