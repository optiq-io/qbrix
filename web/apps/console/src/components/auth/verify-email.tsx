"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button, buttonClass } from "@qbrix/ui/components/button";
import { TextField } from "@qbrix/ui/components/field";
import { safeRedirect, withRedirect } from "@/lib/auth/redirect";
import { useDeployment } from "@/lib/deployment";
import { auth } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/types";
import { routes } from "@/config/routes";
import { countdown } from "./copy";
import { AsideLink, AuthAside, AuthBody, AuthTitle } from "./page";
import { TooManyTries } from "./too-many-tries";
import { useHost } from "./use-host";
import { useRetryAfter } from "./use-retry-after";

type Verifying = "asking" | "verified" | "expired";

export function VerifyEmail() {
  const params = useSearchParams();
  const token = params.get("token");
  const redirect = safeRedirect(params.get("redirect"));
  const [state, setState] = useState<Verifying>(token ? "asking" : "expired");

  if (state === "asking" && token) {
    return <Confirm token={token} redirect={redirect} onDone={setState} />;
  }
  if (state === "verified") return <Verified redirect={redirect} />;
  return <Expired redirect={redirect} />;
}

function Confirm({
  token,
  redirect,
  onDone,
}: {
  token: string;
  redirect: string;
  onDone: (state: Verifying) => void;
}) {
  const limit = useRetryAfter();
  const [password, setPassword] = useState("");
  const [wrong, setWrong] = useState(false);
  const [checking, setChecking] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setWrong(false);
    setChecking(true);
    try {
      await auth.verifyEmail(token, password);
      onDone("verified");
    } catch (err) {
      if (limit.capture(err)) return;
      if (err instanceof ApiError && err.code === "INCORRECT_PASSWORD") setWrong(true);
      // a bad, used or expired token all answer 400, so any other refusal reads as expired
      else onDone("expired");
    } finally {
      setChecking(false);
    }
  }

  return (
    <>
      <AuthTitle title="Confirm your address">Enter the password you chose when you signed up.</AuthTitle>
      <form onSubmit={submit}>
        <AuthBody>
          {limit.blocked && <TooManyTries />}
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            required
            autoFocus
            value={password}
            error={wrong ? "That isn't the password for this account." : undefined}
            onChange={(e) => {
              setPassword(e.target.value);
              setWrong(false);
            }}
          />
          <Button type="submit" size="lg" className="mt-1 w-full" disabled={checking || limit.blocked}>
            {limit.blocked ? `Try again in ${countdown(limit.remaining)}` : "Verify"}
          </Button>
          <AuthAside>
            Didn&apos;t choose one?{" "}
            <AsideLink href={withRedirect("/forgot-password", redirect)}>Set a new password</AsideLink>
          </AuthAside>
        </AuthBody>
      </form>
    </>
  );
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
