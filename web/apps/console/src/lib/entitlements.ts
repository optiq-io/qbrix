"use client";

import { useCallback } from "react";
import { useAuth } from "@/lib/auth/context";
import type { Edition } from "@/lib/api/types";

// mirrors FEATURES in svc/proxy/src/proxysvc/core/entitlements.py
export type Feature = "rbac" | "sso";

// the backend answers all three states, and the two closed ones differ:
//
//   locked → the deployment sells the feature and this tenant's tier does not
//            include it. render the upgrade prompt.
//   absent → the deployment does not offer it at all: there is no billing to
//            upgrade through. render nothing; an upgrade prompt here is an
//            offer we cannot honour.
export type GateState = "granted" | "locked" | "absent";

type Entitlements = {
  /** null until the profile lands, and for a signed-out visitor */
  edition: Edition | null;
  gate: (feature: Feature) => GateState;
  hasRBAC: boolean;
};

export function useEntitlements(): Entitlements {
  const { user } = useAuth();
  const features = user?.features;
  const locked = user?.locked_features;
  const edition = user?.edition ?? null;

  const gate = useCallback(
    (feature: Feature): GateState => {
      if (features?.includes(feature)) return "granted";
      if (locked?.includes(feature)) return "locked";
      return "absent";
    },
    [features, locked],
  );

  return {
    edition,
    gate,
    hasRBAC: gate("rbac") === "granted",
  };
}
