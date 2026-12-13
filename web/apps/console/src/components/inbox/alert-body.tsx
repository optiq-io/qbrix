"use client";

import { StateBadge } from "@qbrix/ui/components/state";
import { Facts, Piece } from "@/components/header/header";
import { alertTokens } from "@/lib/alert/alert";
import { alertFacts } from "@/lib/alert/fact";
import type { Alert } from "@/lib/api/types";
import { OpenLoop } from "./inbox-row";

const SERVING = "Serving continues. Decisions that get no outcome within the window seal with 0.";

export function AlertBody({ alert, now }: { alert: Alert; now: number }) {
  return (
    <article className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <StateBadge state="part">Needs a look</StateBadge>
        <p className="text-[19px] leading-[26px]">
          {alertTokens(alert).map((token, at) => (
            <Piece key={at} token={token} />
          ))}
        </p>
      </div>
      <Facts facts={alertFacts(alert, now)} />
      <p className="n-body text-n-text-2">{SERVING}</p>
      <OpenLoop loopKey={alert.loop.key} size="md" />
    </article>
  );
}
