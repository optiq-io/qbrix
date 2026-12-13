import type { User } from "@/lib/api/types";

export function planLabel(tier: NonNullable<User["plan_tier"]>): string {
  return tier.charAt(0).toUpperCase() + tier.slice(1);
}

export function takeCheckoutRedirect(): string | null {
  return null;
}
