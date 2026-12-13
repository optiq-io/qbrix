"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CircleCheck, Mail, TriangleAlert } from "lucide-react";
import { Button } from "@qbrix/ui/components/button";
import { TextField } from "@qbrix/ui/components/field";
import { Notice } from "@qbrix/ui/components/notice";
import { useAuth } from "@/lib/auth/context";
import { isAuthorizeLink, isChangeLink, safeRedirect, withRedirect } from "@/lib/auth/redirect";
import { auth } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/types";
import { resolveApiError } from "@/lib/api/handle-error";
import { takeCheckoutRedirect } from "@/lib/edition";
import { countdown } from "./copy";
import { AsideLink, AuthAside, AuthBody, AuthTitle } from "./page";
import { TooManyTries } from "./too-many-tries";
import { useHost } from "./use-host";
import { useRetryAfter } from "./use-retry-after";

const ARRIVED: Record<string, string> = {
  registered: "Your account is ready. Sign in.",
  invited: "You've joined the workspace. Sign in.",
  verified: "Your email is verified. Sign in.",
  reset: "Your password is changed. Sign in with it.",
};

type Refusal = { kind: "password" } | { kind: "unverified" } | { kind: "other"; message: string };

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const host = useHost();
  const { login } = useAuth();
  const limit = useRetryAfter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [resent, setResent] = useState(false);
  const [resending, setResending] = useState(false);

  const redirect = safeRedirect(params.get("redirect"));
  const toConnection = isAuthorizeLink(redirect);
  const toChange = isChangeLink(redirect);
  const arrived = Object.keys(ARRIVED).find((key) => params.get(key));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setRefusal(null);
    setLoading(true);
    try {
      await login(email, password);
      router.replace(takeCheckoutRedirect() ?? redirect);
    } catch (err) {
      if (limit.capture(err)) return;
      if (err instanceof ApiError && err.status === 401) setRefusal({ kind: "password" });
      else if (err instanceof ApiError && err.code === "EMAIL_NOT_VERIFIED") setRefusal({ kind: "unverified" });
      else setRefusal({ kind: "other", message: resolveApiError(err, "Signing in didn't work.").message });
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    setResending(true);
    try {
      await auth.resendVerification(email, redirect);
    } catch (err) {
      limit.capture(err);
    } finally {
      // the endpoint answers the same for any address, so a failure says nothing either
      setResent(true);
      setResending(false);
    }
  }

  const unverified = refusal?.kind === "unverified";
  const quiet = unverified || limit.blocked;
  const label = limit.blocked
    ? `Try again in ${countdown(limit.remaining)}`
    : toConnection
      ? "Sign in and approve"
      : toChange
        ? "Sign in and open the change"
        : "Sign in";

  return (
    <>
      <AuthTitle title="Sign in">
        {toConnection
          ? "to approve the connection. You'll come straight back to it."
          : toChange
            ? "to open the change."
            : `to qbrix at ${host}`}
      </AuthTitle>
      <form onSubmit={submit}>
        <AuthBody>
          {limit.blocked ? (
            <TooManyTries />
          ) : unverified ? (
            <Notice tone="part" icon={Mail} title="Verify your email first.">
              We sent a link to {email} when you registered. It works for 24 hours.
            </Notice>
          ) : refusal?.kind === "other" ? (
            <Notice tone="no" icon={TriangleAlert} title={refusal.message} />
          ) : (
            arrived && !refusal && <Notice tone="ok" icon={CircleCheck} title={ARRIVED[arrived]} />
          )}
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            error={refusal?.kind === "password" ? "That password isn't right." : undefined}
            onChange={(e) => {
              setPassword(e.target.value);
              if (refusal?.kind === "password") setRefusal(null);
            }}
          />
          {!quiet && (
            <Link href="/forgot-password" className="n-meta w-fit text-n-text-2 hover:text-n-text-1">
              Forgot your password?
            </Link>
          )}
          <Button type="submit" size="lg" className="mt-1 w-full" disabled={loading || limit.blocked}>
            {label}
          </Button>
          {unverified && !limit.blocked && (
            <Button variant="secondary" size="lg" className="w-full" onClick={resend} disabled={resending || resent}>
              {resent ? "Sent. Check your inbox." : "Send a new link"}
            </Button>
          )}
          {!quiet && !toConnection && (
            <AuthAside>
              No account yet? <AsideLink href={withRedirect("/register", redirect)}>Register</AsideLink>
            </AuthAside>
          )}
        </AuthBody>
      </form>
    </>
  );
}
