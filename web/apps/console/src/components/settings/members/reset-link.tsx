"use client";

import { format } from "date-fns";
import { Button } from "@qbrix/ui/components/button";
import type { ResetLink } from "@/lib/api/types";
import { SecretLine, SecretPanel } from "../secret";

/** a reset link the API just made, with whom it's for: its link is in this answer only */
export type ResetMade = { who: string; link: ResetLink };

export function ResetLinkMade({ made, onDone }: { made: ResetMade; onDone: () => void }) {
  const { who, link } = made;
  const until = format(link.expires_at * 1000, "d MMM, HH:mm");

  return (
    <SecretPanel title={`Send ${who} this reset link yourself`}>
      <p className="n-meta text-n-text-2">
        This install doesn&rsquo;t send email, so the link is how {who} chooses a new password. It works once, until{" "}
        {until}, and isn&rsquo;t shown again. Anyone with it can set {who}&rsquo;s password, so send it somewhere only
        they read.
      </p>
      <SecretLine value={link.reset_url} action="Copy link" />
      <div>
        <Button variant="secondary" size="sm" onClick={onDone}>
          Done
        </Button>
      </div>
    </SecretPanel>
  );
}
