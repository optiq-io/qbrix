"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button, buttonClass } from "@qbrix/ui/components/button";
import { TextField } from "@qbrix/ui/components/field";
import { SkeletonText } from "@qbrix/ui/components/skeleton";
import { safeRedirect, withRedirect } from "@/lib/auth/redirect";
import { useDeployment } from "@/lib/deployment";
import { auth } from "@/lib/api/auth";
import { routes } from "@/config/routes";
import { countdown } from "./copy";
import { AuthBody, AuthTitle } from "./page";
import { TooManyTries } from "./too-many-tries";
import { useHost } from "./use-host";
import { useRetryAfter } from "./use-retry-after";

type Verifying = "verifying" | "verified" | "expired";

export function VerifyEmail() {
  const params = useSearchParams();
  const token = params.get("token");
  const redirect = safeRedirect(params.get("redirect"));
  const [state, setState] = useState<Verifying>(token ? "verifying" : "expired");

  useEffect(() => {
    if (!token) return;
    // a bad, used or expired token all answer 400, so any refusal reads as expired
    auth
      .verifyEmail(token)
      .then(() => setState("verified"))
      .catch(() => setState("expired"));
  }, [token]);

  if (state === "verifying") {
    return (
      <div className="flex flex-col gap-3" aria-busy>
        <SkeletonText type="lead" width={200} />
        <SkeletonText width={300} />
      </div>
    );
  }
  if (state === "verified") return <Verified redirect={redirect} />;
  return <Expired redirect={redirect} />;
}

function Verified({ redirect }: { redirect: string }) {
  const host = useHost();
  const { isCloud } = useDeployment();
  return (
    <>
      <AuthTitle title="You're verified">
        Your address is confirmed on {host}. Sign in to open your workspace.
      </AuthTitle>
      <AuthBody>
        <Link href={withRedirect("/login?verified=true", redirect)} className={buttonClass("primary", "lg", "w-full")}>
          Sign in
        </Link>
        {isCloud && (
          <Link
            href={`${routes.onboardingBilling}?from=onboarding`}
            className={buttonClass("secondary", "lg", "w-full")}
          >
            Choose a plan
          </Link>
        )}
      </AuthBody>
    </>
  );
}

function Expired({ redirect }: { redirect: string }) {
  const limit = useRetryAfter();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    try {
      await auth.resendVerification(email, redirect);
    } catch (err) {
      limit.capture(err);
    } finally {
      // the endpoint answers the same for any address, so a failure says nothing either
      setSent(true);
      setSending(false);
    }
  }

  return (
    <>
      <AuthTitle title="This link has expired">
        Verification links work for 24 hours. We&apos;ll send a new one to the same address.
      </AuthTitle>
      <form onSubmit={send}>
        <AuthBody>
          {limit.blocked && <TooManyTries />}
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setSent(false);
            }}
          />
          <Button type="submit" size="lg" className="mt-1 w-full" disabled={sending || sent || limit.blocked}>
            {limit.blocked
              ? `Try again in ${countdown(limit.remaining)}`
              : sent
                ? "Sent. Check your inbox."
                : "Send a new link"}
          </Button>
        </AuthBody>
      </form>
    </>
  );
}
