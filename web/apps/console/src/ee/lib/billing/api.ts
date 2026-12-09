import { apiFetch } from "@/lib/api/client";
import type { BillingSubscription, CheckoutSession } from "./types";

export const billing = {
  createCheckoutSession: async (
    priceId: string,
    successUrl: string,
    cancelUrl: string
  ): Promise<CheckoutSession> => {
    return apiFetch("/v1/ee/billing/checkout/session", {
      method: "POST",
      body: JSON.stringify({
        price_id: priceId,
        success_url: successUrl,
        cancel_url: cancelUrl,
      }),
    });
  },
  getSubscription: async (): Promise<BillingSubscription> => {
    return apiFetch("/v1/ee/billing/subscription");
  },
};
