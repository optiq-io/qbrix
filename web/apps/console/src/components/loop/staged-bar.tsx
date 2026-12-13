"use client";

import { useState } from "react";
import { StagedBar } from "@qbrix/ui/components/staged-bar";
import type { Loop } from "@/lib/api/types";
import { activeEdits, editId, editsBody, planLine, refusalText } from "@/lib/loop/edits";
import { ReviewDialog } from "./review-dialog";
import { useApplyEdits, useStagedEdits, type EditsCheck } from "./staged-edits";

/** every edit staged on the loop's tabs: what applying them does, Review, Discard and Apply */
export function LoopStagedBar({ loop, check, canEdit }: { loop: Loop; check: EditsCheck; canEdit: boolean }) {
  const { edits: staged, discardAll } = useStagedEdits();
  const edits = activeEdits(staged);
  const apply = useApplyEdits(loop);
  const [reviewing, setReviewing] = useState(false);

  const refused = check.errors
    ? "Fix the staged edits before applying."
    : check.refusal
      ? refusalText(check.refusal)
      : undefined;
  const line = check.plan ? planLine(check.plan, loop.state === "draft") : "Checking what this does…";

  return (
    <>
      <StagedBar
        count={edits.length}
        line={line}
        refused={refused}
        canEdit={canEdit}
        applying={apply.isPending}
        onReview={() => setReviewing(true)}
        onDiscard={discardAll}
        onApply={() => {
          const built = editsBody(loop, edits);
          if (built.body) apply.mutate({ body: built.body, drop: staged.map(editId) });
        }}
      />
      <ReviewDialog open={reviewing && edits.length > 0} loop={loop} check={check} onClose={() => setReviewing(false)} />
    </>
  );
}
