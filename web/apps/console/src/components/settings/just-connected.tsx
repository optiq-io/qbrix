"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Check, X } from "lucide-react";
import { CONNECTED_PARAM } from "./connect-client";

/** the line a connection's page opens with right after Connect your client, read once: the address loses it, so a reload doesn't say it again */
export function JustConnected({ client, hasLevels }: { client: string; hasLevels: boolean }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(() => params.get(CONNECTED_PARAM) === "1");

  useEffect(() => {
    if (params.has(CONNECTED_PARAM)) router.replace(pathname, { scroll: false });
  }, [params, pathname, router]);

  if (!open) return null;

  return (
    <div role="status" className="flex items-start gap-2.5 rounded-n-panel bg-n-ok-bg px-4 py-3 text-n-ok-fg">
      <Check size={14} className="mt-0.5 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 n-meta">
        <span className="font-medium">{client} is connected and acts as you.</span>
        <span>
          Ask it something, like &ldquo;What loops do we have, and does any need me?&rdquo;
          {hasLevels && " Its levels below are the defaults; change any of them here."}
        </span>
      </div>
      <button type="button" aria-label="Dismiss" onClick={() => setOpen(false)} className="shrink-0 opacity-70 hover:opacity-100">
        <X size={14} />
      </button>
    </div>
  );
}
