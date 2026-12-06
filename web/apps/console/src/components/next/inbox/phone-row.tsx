"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useFrozen } from "@qbrix/ui/next/offline";
import { routes } from "@/config/routes";
import { isWarning } from "@/lib/alert/alert";
import { useAuth } from "@/lib/auth/context";
import { canUndo } from "@/lib/change/row";
import type { InboxRow } from "@/lib/inbox/item";
import { InboxRowView } from "./inbox-row";
import { ResumeSheet, UndoStep } from "./inbox-step";

export function PhoneInboxRow({ row }: { row: InboxRow }) {
  const router = useRouter();
  const { user } = useAuth();
  const frozen = useFrozen();
  const [open, setOpen] = useState(false);
  const canEdit = user?.role !== "viewer" && !frozen;

  if (row.kind === "launch") {
    return <InboxRowView row={row} selected={false} onSelect={() => router.push(routes.next.loop(row.loopKey))} />;
  }
  if (row.kind === "alert") {
    if (row.section === "notified") return <InboxRowView row={row} selected={false} />;
    if (isWarning(row.alert)) return <InboxRowView row={row} selected={false} action="open" />;
    return (
      <>
        <InboxRowView row={row} selected={false} action={canEdit ? "resume" : undefined} onAction={() => setOpen(true)} />
        <ResumeSheet alert={row.alert} open={open} onClose={() => setOpen(false)} />
      </>
    );
  }
  const undoable = canEdit && row.section === "notified" && canUndo(row.entry);
  return (
    <InboxRowView
      row={row}
      selected={false}
      action={undoable ? "undo" : undefined}
      onSelect={() => router.push(routes.next.change(row.key))}
      onAction={() => setOpen(true)}
    >
      {open && undoable && <UndoStep entry={row.entry} onClose={() => setOpen(false)} />}
    </InboxRowView>
  );
}
