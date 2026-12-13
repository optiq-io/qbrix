"use client";

import { Copy } from "lucide-react";
import { Button } from "@qbrix/ui/components/button";
import { useCopy } from "@qbrix/ui/components/copy";

/** holds a secret the API gives only once. what it shows stays out of the query cache */
export function SecretPanel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-2 rounded-n-panel border border-n-new-fg bg-n-new-bg px-3.5 py-3">
      <p className="n-body font-medium text-n-new-fg">{title}</p>
      {children}
    </div>
  );
}

export function SecretLine({ value, action = "Copy" }: { value: string; action?: string }) {
  const [copied, copy] = useCopy();
  return (
    <div className="flex items-center gap-2 rounded-n-control bg-n-surface px-2.5 py-2">
      <code className="n-mono n-meta min-w-0 flex-1 break-all text-n-text-1">{value}</code>
      <Button variant="secondary" size="sm" onClick={() => copy(value)}>
        <Copy size={12} />
        {copied ? "Copied" : action}
      </Button>
    </div>
  );
}
