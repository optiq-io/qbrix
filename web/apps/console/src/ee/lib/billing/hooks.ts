"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { billing } from "./api";
import type { BillingSubscription } from "./types";

export function useSubscription() {
  return useQuery<BillingSubscription>({
    queryKey: ["billing", "subscription"],
    queryFn: billing.getSubscription,
    staleTime: 1000 * 60, // 1 minute
  });
}

export function useCreateCheckoutSession() {
  return useMutation({
    mutationFn: ({
      priceId,
      successUrl,
      cancelUrl,
    }: {
      priceId: string;
      successUrl: string;
      cancelUrl: string;
    }) => billing.createCheckoutSession(priceId, successUrl, cancelUrl),
    onSuccess: (data) => {
      // Redirect to Stripe Checkout
      window.location.href = data.url;
    },
  });
}
