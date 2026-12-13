"use client";

import { useMemo, useState } from "react";
import { Button } from "@qbrix/ui/components/button";
import { Dialog } from "@qbrix/ui/components/dialog";
import { TextArea } from "@qbrix/ui/components/field";
import { ReviewAnchor, ReviewLine, ReviewRail, ReviewRefusal, type ReviewChoice } from "@qbrix/ui/components/review";
import { StagedTag } from "@qbrix/ui/components/staged";
import { applyLabel } from "@qbrix/ui/components/staged-bar";
import { routes } from "@/config/routes";
import type { Loop } from "@/lib/api/types";
import {
  activeEdits,
  editGroup,
  editId,
  editLine,
  editPart,
  editsBody,
  editTab,
  groupOf,
  refusalPart,
  refusalText,
  type EditGroup,
  type EditTab,
  type StagedEdit,
} from "@/lib/loop/edits";
import { useApplyEdits, useEditsCheck, useStagedEdits, type EditsCheck } from "./staged-edits";

const TABS: Record<EditTab, { label: string; href: (key: string) => string }> = {
  brief: { label: "Brief", href: routes.loopBrief },
  delivery: { label: "Delivery", href: routes.loopDelivery },
};

const GROUP_ORDER: EditGroup["key"][] = ["cycle", "now"];

function tally(choices: ReviewChoice[]): string | undefined {
  const count = (choice: ReviewChoice) => choices.filter((candidate) => candidate === choice).length;
  if (count("apply") === choices.length) return undefined;
  return [
    count("apply") > 0 && `${count("apply")} ${count("apply") === 1 ? "applies" : "apply"}`,
    count("keep") > 0 && `${count("keep")} kept staged`,
    count("discard") > 0 && `${count("discard")} discarded`,
  ]
    .filter(Boolean)
    .join(", ");
}

function tabsOf(edits: StagedEdit[]): string {
  const tabs = [...new Set(edits.map(editTab))].map((tab) => TABS[tab].label);
  return tabs.join(" and ");
}

export function ReviewDialog({
  open,
  loop,
  check,
  onClose,
}: {
  open: boolean;
  loop: Loop;
  /** the check of every staged edit, which groups them */
  check: EditsCheck;
  onClose: () => void;
}) {
  return open ? <ReviewBody loop={loop} check={check} onClose={onClose} /> : null;
}

function ReviewBody({ loop, check, onClose }: { loop: Loop; check: EditsCheck; onClose: () => void }) {
  const { edits: staged, discardAll, unstage } = useStagedEdits();
  const edits = useMemo(() => activeEdits(staged), [staged]);
  const [choices, setChoices] = useState<Record<string, ReviewChoice>>({});
  const [reason, setReason] = useState("");
  const choiceOf = (edit: StagedEdit) => choices[editId(edit)] ?? "apply";

  const applying = edits.filter((edit) => choiceOf(edit) === "apply");
  const subset = useEditsCheck(loop, applying, applying.length > 0);
  const apply = useApplyEdits(loop);

  const groups = GROUP_ORDER.flatMap((key) => {
    const lines = edits.filter((edit) => groupOf(loop, check.plan, edits, edit) === key);
    return lines.length > 0 ? [{ group: editGroup(loop, check.plan, key), lines }] : [];
  });
  const refusal = subset.refusal;
  const refusedGroup = refusal
    ? (groups.find(({ lines }) =>
        lines.some((edit) => choiceOf(edit) === "apply" && editPart(edit) === refusalPart(refusal)),
      )?.group.key ?? groups[0]?.group.key)
    : undefined;

  const all = applying.length === edits.length;
  const label = all ? applyLabel(edits.length) : `Apply ${applying.length}`;
  const discarding = edits.filter((edit) => choiceOf(edit) === "discard").map(editId);
  const blocked = applying.length === 0 ? discarding.length === 0 : Boolean(refusal) || Boolean(subset.errors);

  const submit = () => {
    if (applying.length === 0) {
      unstage(...discarding);
      onClose();
      return;
    }
    const built = editsBody(loop, applying, reason);
    if (!built.body) return;
    const blank = staged.filter((edit) => !edits.includes(edit)).map(editId);
    const drop = [...edits.filter((edit) => choiceOf(edit) !== "keep").map(editId), ...blank];
    apply.mutate({ body: built.body, drop }, { onSuccess: onClose });
  };

  const summary = [`${edits.length} ${edits.length === 1 ? "edit" : "edits"}`, tally(edits.map(choiceOf)) ?? tabsOf(edits)].join(" · ");

  return (
    <Dialog
      open
      onClose={onClose}
      title="Review staged edits"
      width={640}
      dismissable={!apply.isPending}
      footer={
        <>
          <Button
            variant="quiet"
            className="mr-auto text-n-text-2"
            disabled={apply.isPending}
            onClick={() => {
              discardAll();
              onClose();
            }}
          >
            Discard all
          </Button>
          <Button variant="secondary" disabled={apply.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={blocked || apply.isPending} onClick={submit}>
            {apply.isPending ? "Applying…" : applying.length === 0 ? "Discard" : label}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-1">
        <p className="n-meta flex items-center gap-2 text-n-text-3">
          <StagedTag />
          {summary}
        </p>
        <p className="n-lead text-n-text-1">
          You <span className="text-n-text-2">are changing</span> <span className="font-medium">{loop.name}.</span>
        </p>
        <p className="n-meta text-n-text-2">Choose what happens to each edit.</p>
      </div>

      <ReviewRail>
        {groups.map(({ group, lines }) => (
          <div key={group.key} className="flex flex-col gap-3">
            <ReviewAnchor
              mark={group.mark}
              title={group.title}
              caption={group.caption}
              quiet={lines.every((edit) => choiceOf(edit) !== "apply")}
            >
              {refusal && refusedGroup === group.key && <ReviewRefusal>{refusalText(refusal)}</ReviewRefusal>}
            </ReviewAnchor>
            {lines.map((edit) => {
              const line = editLine(loop, edits, edit);
              const tab = TABS[editTab(edit)];
              return (
                <ReviewLine
                  key={editId(edit)}
                  {...line}
                  tab={{ label: tab.label, href: tab.href(loop.key) }}
                  choice={choiceOf(edit)}
                  onChoice={(choice) => setChoices((current) => ({ ...current, [editId(edit)]: choice }))}
                />
              );
            })}
          </div>
        ))}
      </ReviewRail>

      <TextArea
        label="Why, optional · kept on every change this makes"
        rows={2}
        value={reason}
        disabled={apply.isPending}
        onChange={(event) => setReason(event.target.value)}
      />
    </Dialog>
  );
}
