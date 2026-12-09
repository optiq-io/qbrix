import type { User } from "@/lib/api/types";

// taken from the wire field rather than restated, so a new tier cannot be known
// to one side and not the other
export type PlanTier = NonNullable<User["plan_tier"]>;

export interface BillingSubscription {
  id: string;
  plan_tier: PlanTier;
  status: "active" | "canceled" | "past_due" | "trialing" | "inactive";
  current_period_start: number;
  current_period_end: number;
  cancel_at_period_end: boolean;
  canceled_at?: number;
}

export interface CheckoutSession {
  session_id: string;
  url: string;
}
