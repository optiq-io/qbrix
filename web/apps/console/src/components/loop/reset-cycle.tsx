"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@qbrix/ui/components/button";
import { TextArea } from "@qbrix/ui/components/field";
import { loops } from "@/lib/api/loops";
import type { Loop } from "@/lib/api/types";
import { resetConsequence } from "@/lib/loop/cycle";
import { useNewCycle } from "./new-cycle";
import { StagedPanel } from "./staged-action";

export function ResetCycle({ loop, onCancel, onDone }: { loop: Loop; onCancel: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const { title, body } = resetConsequence(loop.cycle?.number ?? 0);
  const reset = useNewCycle({
    loopKey: loop.key,
    send: (given: string) => loops.resetCycle(loop.key, given || undefined),
    onDone,
  });

  return (
    <StagedPanel
      title={title}
      field={
        <TextArea
          label="Reason, optional"
          rows={2}
          value={reason}
          disabled={reset.isPending}
          onChange={(event) => setReason(event.target.value)}
        />
      }
      action={
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="secondary" disabled={reset.isPending} onClick={onCancel}>
            Cancel
          </Button>
          <Button disabled={reset.isPending} onClick={() => reset.mutate(reason.trim())}>
            <RotateCcw size={13} />
            {reset.isPending ? "Resetting" : "Reset cycle"}
          </Button>
        </div>
      }
    >
      {body}
    </StagedPanel>
  );
}
