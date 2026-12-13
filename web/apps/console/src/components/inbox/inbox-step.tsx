"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Play, Undo2 } from "lucide-react";
import { Button } from "@qbrix/ui/components/button";
import { TextArea, TextField } from "@qbrix/ui/components/field";
import { Sheet } from "@qbrix/ui/components/sheet";
import { routes } from "@/config/routes";
import { loops } from "@/lib/api/loops";
import { queryKeys } from "@/lib/api/query-keys";
import type { Alert, ChangeEntry } from "@/lib/api/types";
import { asSentence } from "@/lib/change/refusal";
import { undoConsequence, undoLabel } from "@/lib/change/row";
import { isDecisionErrors } from "@/lib/loop/pause";
import { useUndo } from "../change/use-undo";
import { ResumeConsequence, useResume } from "../loop/paused-overview";

const WARNING = "flex flex-col gap-1 rounded-n-control bg-n-part-bg p-3";

export function UndoStep({ entry, onClose }: { entry: ChangeEntry; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const { undo, pending, refusalFor } = useUndo({ onUndone: onClose });
  const refusal = refusalFor(entry.id);
  const consequence = undoConsequence(entry);
  const submit = () => undo(entry.id, reason.trim() || undefined);

  if (refusal) {
    return (
      <div role="alert" className={WARNING}>
        <p className="n-body font-medium text-n-part-fg">Can&apos;t undo this one.</p>
        {refusal.kind === "moved" ? (
          <p className="n-meta leading-[1.45] text-n-text-1">
            A later change moved the same thing.{" "}
            <Link href={routes.change(refusal.laterId)} className="font-medium underline">
              Open it
            </Link>{" "}
            and undo it first.
          </p>
        ) : (
          <p className="n-meta leading-[1.45] text-n-text-1">{asSentence(refusal.detail)}</p>
        )}
        <div className="pt-1">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-n-panel border border-n-line bg-n-surface p-3">
      {consequence && <p className="n-meta leading-[1.45] text-n-text-1">{consequence}</p>}
      <TextField
        label="Why undo?"
        hideLabel
        autoFocus
        className="[&_input]:h-8 [&_input]:text-xs"
        placeholder="Why undo? Optional"
        value={reason}
        disabled={pending}
        onChange={(event) => setReason(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            submit();
          }
          if (event.key === "Escape") onClose();
        }}
      />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="sm" disabled={pending} onClick={onClose}>
          Keep
        </Button>
        <Button size="sm" disabled={pending} onClick={submit}>
          <Undo2 size={12} />
          {undoLabel(entry)}
        </Button>
      </div>
    </div>
  );
}

export function ResumeStep({ alert, now, onClose }: { alert: Alert; now: number; onClose: () => void }) {
  const loop = useQuery({
    queryKey: queryKeys.loops.detail(alert.loop.key),
    queryFn: () => loops.get(alert.loop.key),
    staleTime: 0,
  });
  if (!loop.data) return <p className="n-meta text-n-text-3">Reading {alert.loop.name}…</p>;
  const pause = {
    id: alert.id,
    at: Date.parse(alert.opened_at),
    byQbrix: true,
    evidence: isDecisionErrors(alert.evidence) ? alert.evidence : null,
  };
  return <ResumeConsequence loop={loop.data} pause={pause} now={now} stacked onCancel={onClose} onDone={onClose} />;
}

/** no composed consequence on a phone, only the loop's name */
export function ResumeSheet({ alert, open, onClose }: { alert: Alert; open: boolean; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const { resume, pending } = useResume(alert.loop.key, onClose);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      dismissable={!pending}
      title={`Resume ${alert.loop.name}`}
      actions={
        <>
          <Button variant="secondary" size="lg" className="h-12" disabled={pending} onClick={onClose}>
            Keep paused
          </Button>
          <Button size="lg" className="h-12" disabled={pending} onClick={() => resume(reason)}>
            <Play size={16} />
            {pending ? "Resuming" : "Resume"}
          </Button>
        </>
      }
    >
      <TextArea
        label="Reason, optional"
        rows={3}
        maxLength={2000}
        value={reason}
        disabled={pending}
        onChange={(event) => setReason(event.target.value)}
      />
    </Sheet>
  );
}
