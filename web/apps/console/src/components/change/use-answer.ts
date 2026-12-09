"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { changes } from "@/lib/api/changes";
import { queryKeys } from "@/lib/api/query-keys";
import { useApiErrorToast } from "@/lib/api/use-api-error-toast";
import { answerRefusalOf, type AnswerRefusal } from "@/lib/change/refusal";

type Answer = { id: string; approve: true; raiseLevel: boolean } | { id: string; approve: false; reason?: string };

export function useAnswer() {
  const queryClient = useQueryClient();
  const showError = useApiErrorToast();
  const [refused, setRefused] = useState<{ id: string; refusal: AnswerRefusal } | null>(null);

  const mutation = useMutation({
    mutationFn: (answer: Answer) =>
      answer.approve
        ? changes.approve(answer.id, { raiseLevel: answer.raiseLevel })
        : changes.decline(answer.id, answer.reason),
    onSuccess: (entry) => {
      setRefused(null);
      queryClient.setQueryData(queryKeys.changes.detail(entry.id), entry);
    },
    // replaces the global toast, so anything but a refusal has to show it itself
    onError: (error, { id }) => {
      const refusal = answerRefusalOf(error);
      if (refusal) setRefused({ id, refusal });
      else showError(error);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.changes.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.inbox.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.loops.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.metrics.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.connections.all });
    },
  });

  const answer = (next: Answer) => {
    if (!mutation.isPending) mutation.mutate(next);
  };

  return {
    approve: (id: string, raiseLevel: boolean) => answer({ id, approve: true, raiseLevel }),
    decline: (id: string, reason?: string) => answer({ id, approve: false, reason }),
    pending: mutation.isPending,
    refusalFor: (id: string) => (refused?.id === id ? refused.refusal : null),
  };
}
