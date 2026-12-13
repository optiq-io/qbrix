"use client";

import { useState } from "react";
import { useMutation, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { Button } from "@qbrix/ui/components/button";
import { TextArea } from "@qbrix/ui/components/field";
import { loops } from "@/lib/api/loops";
import { queryKeys } from "@/lib/api/query-keys";
import type { LoopHistoryPage } from "@/lib/api/types";
import { showsNotesByPeople, type HistoryFilters } from "@/lib/loop/history";
import { StagedPanel } from "./staged-action";

const NOTE_MAX_LENGTH = 4000;

type HistoryData = InfiniteData<LoopHistoryPage, string | undefined>;

export function NoteComposer({
  loopKey,
  filters,
  onCancel,
  onDone,
}: {
  loopKey: string;
  filters: HistoryFilters;
  onCancel: () => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");

  const add = useMutation({
    mutationFn: (note: string) => loops.addNote(loopKey, note),
    onSuccess: (entry) => {
      if (showsNotesByPeople(filters)) {
        queryClient.setQueryData<HistoryData>(queryKeys.loops.history(loopKey, filters), (data) =>
          data && data.pages.length > 0
            ? { ...data, pages: [{ ...data.pages[0], entries: [{ ...entry, type: "change" as const }, ...data.pages[0].entries] }, ...data.pages.slice(1)] }
            : data,
        );
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.loops.historyAll(loopKey) });
      queryClient.invalidateQueries({ queryKey: queryKeys.loops.historyCountsAll(loopKey) });
      queryClient.invalidateQueries({ queryKey: queryKeys.loops.changes(loopKey) });
      queryClient.invalidateQueries({ queryKey: queryKeys.changes.all });
      onDone();
    },
  });

  const note = text.trim();

  return (
    <StagedPanel
      title="A note stays in this loop's history."
      field={
        <TextArea
          label="Note"
          rows={3}
          maxLength={NOTE_MAX_LENGTH}
          value={text}
          disabled={add.isPending}
          onChange={(event) => setText(event.target.value)}
        />
      }
      action={
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="secondary" disabled={add.isPending} onClick={onCancel}>
            Cancel
          </Button>
          <Button disabled={add.isPending || !note} onClick={() => add.mutate(note)}>
            {add.isPending ? "Adding" : "Add note"}
          </Button>
        </div>
      }
    >
      Everyone in the workspace reads it here, and agents read it before proposing a change. It can&apos;t be edited or
      undone; to correct it, add another note.
    </StagedPanel>
  );
}
