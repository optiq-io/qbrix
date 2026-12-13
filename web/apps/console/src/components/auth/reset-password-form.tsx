"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { Button, buttonClass } from "@qbrix/ui/components/button";
import { TextField } from "@qbrix/ui/components/field";
import { Notice } from "@qbrix/ui/components/notice";
import { auth } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/types";
import { resolveApiError } from "@/lib/api/handle-error";
import { countdown } from "./copy";
import { AuthBody, AuthTitle } from "./page";
import { TooManyTries } from "./too-many-tries";
import { useHost } from "./use-host";
import { useRetryAfter } from "./use-retry-after";

/** shared by the emailed link and the link an admin makes */
export function ResetPasswordForm() {
  const router = useRouter();
  const token = useSearchParams().get("token");
  const host = useHost();
  const limit = useRetryAfter();

  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const [loading, setLoading] = useState(false);
  const [broken, setBroken] = useState(!token);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== again) {
      setMismatch(true);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await auth.resetPassword(token!, password);
      router.replace("/login?reset=true");
    } catch (err) {
      if (limit.capture(err)) return;
      // a used, replaced or expired token all answer 400, by design
      if (err instanceof ApiError && err.status === 400) setBroken(true);
      else setError(resolveApiError(err, "Setting the password didn't work.").message);
    } finally {
      setLoading(false);
    }
  }

  if (broken) {
    return (
      <>
        <AuthTitle title="This link doesn't work any more">
          Reset links work once, for a short time. Ask for a new one.
        </AuthTitle>
        <AuthBody>
          <Link href="/forgot-password" className={buttonClass("primary", "lg", "w-full")}>
            Get a new link
          </Link>
          <Link href="/login" className={buttonClass("secondary", "lg", "w-full")}>
            Back to sign in
          </Link>
        </AuthBody>
      </>
    );
  }

  return (
    <>
      <AuthTitle title="Choose a new password">for {host}. You&apos;ll sign in with it next.</AuthTitle>
      <form onSubmit={submit}>
        <AuthBody>
          {limit.blocked ? <TooManyTries /> : error && <Notice tone="no" icon={TriangleAlert} title={error} />}
          <TextField
            label="New password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            autoFocus
            hint="At least 8 characters."
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setMismatch(false);
            }}
          />
          <TextField
            label="Again"
            type="password"
            autoComplete="new-password"
            required
            value={again}
            error={mismatch ? "The passwords don't match." : undefined}
            onChange={(e) => {
              setAgain(e.target.value);
              setMismatch(false);
            }}
          />
          <Button type="submit" size="lg" className="mt-1 w-full" disabled={loading || limit.blocked}>
            {limit.blocked ? `Try again in ${countdown(limit.remaining)}` : "Set password"}
          </Button>
        </AuthBody>
      </form>
    </>
  );
}
