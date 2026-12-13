"use client";

import { Button } from "@qbrix/ui/components/button";

/** an irreversible action's confirmation, in place under what it acts on */
export function Danger({
  title,
  action,
  pending,
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  action: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-col gap-2 rounded-n-panel bg-n-no-bg p-3">
      <p className="n-body font-medium text-n-no-fg">{title}</p>
      <p className="n-meta text-n-text-1">{children}</p>
      <div className="flex gap-2">
        <Button variant="secondary" className="text-n-no-fg" disabled={pending} onClick={onConfirm}>
          {action}
        </Button>
        <Button variant="quiet" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
