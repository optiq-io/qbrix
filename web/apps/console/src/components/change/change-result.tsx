"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { buttonClass } from "@qbrix/ui/components/button";
import { Change } from "@qbrix/ui/components/change";
import { PHONE_BAR } from "@qbrix/ui/components/sheet";
import { routes } from "@/config/routes";
import { inbox } from "@/lib/api/inbox";
import { queryKeys } from "@/lib/api/query-keys";
import type { ChangeEntry } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/context";
import { toChangeResult } from "@/lib/change/answer";
import { inboxSections, nextInboxRow } from "@/lib/inbox/item";
import { PhoneInboxRow } from "../inbox/phone-row";
import { pageData } from "./page-data";

/** an answered change on a phone, then the next thing in the inbox; no undo, since a started cycle and a decline can't be undone */
export function ChangeResult({ entry, now }: { entry: ChangeEntry; now: number }) {
  const { user } = useAuth();
  const read = useQuery({
    queryKey: queryKeys.inbox.all,
    queryFn: () => inbox.get(),
    staleTime: 0,
  });
  const declined = entry.status === "declined";
  const next = read.data ? nextInboxRow(inboxSections(read.data, now), entry.id) : null;

  return (
    <div className="flex flex-1 flex-col">
      <Change
        layout="phone"
        mark={declined ? "declined" : "approved"}
        change={toChangeResult(entry, pageData(entry, user, now))}
        canEdit={false}
        className="flex-1"
      />
      <div className={PHONE_BAR}>
        {next && (
          <section aria-label="Next in your inbox" className="flex flex-col gap-1">
            <h2 className="n-label px-3 pt-1 font-normal text-n-text-3">Next in your inbox</h2>
            <ul>
              <PhoneInboxRow row={next} />
            </ul>
          </section>
        )}
        <Link href={routes.inbox} className={buttonClass("secondary", "lg", "h-12")}>
          Back to inbox
        </Link>
      </div>
    </div>
  );
}
