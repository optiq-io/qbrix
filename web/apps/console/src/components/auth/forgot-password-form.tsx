"use client";

import { useState } from "react";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { Button, buttonClass } from "@qbrix/ui/components/button";
import { TextField } from "@qbrix/ui/components/field";
import { Notice } from "@qbrix/ui/components/notice";
import { useDeployment } from "@/lib/deployment";
import { auth } from "@/lib/api/auth";
import { resolveApiError } from "@/lib/api/handle-error";
import { countdown } from "./copy";
import { AsideButton, AuthAside, AuthBody, AuthEditorial, AuthPage, AuthTitle } from "./page";
import { TooManyTries } from "./too-many-tries";
import { useHost } from "./use-host";
import { useRetryAfter } from "./use-retry-after";

export function ForgotPassword() {
  const { emailEnabled, isLoading } = useDeployment();
  if (isLoading) return <AuthPage />;
  if (!emailEnabled) return <AskAnAdmin />;
  return (
    <AuthPage>
      <ForgotPasswordForm />
    </AuthPage>
  );
}

function ForgotPasswordForm() {
  const host = useHost();
  const limit = useRetryAfter();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setError(null);
    setLoading(true);
    try {
      await auth.forgotPassword(email);
      setSent(true);
    } catch (err) {
      if (limit.capture(err)) return;
      setError(resolveApiError(err, "Sending the link didn't work.").message);
    } finally {
      setLoading(false);
    }
  }

  const notice = limit.blocked ? <TooManyTries /> : error && <Notice tone="no" icon={TriangleAlert} title={error} />;

  if (sent) {
    return (
      <>
        <AuthTitle title="Check your email">
          If {email} has an account on {host}, a reset link is on its way. It works for 15 minutes.
        </AuthTitle>
        <AuthBody>
          {notice}
          <Link href="/login" className={buttonClass("secondary", "lg", "w-full")}>
            Back to sign in
          </Link>
          <AuthAside>
            Nothing came?{" "}
            <AsideButton onClick={send} disabled={loading || limit.blocked}>
              {limit.blocked ? `Send it again in ${countdown(limit.remaining)}` : "Send it again"}
            </AsideButton>
          </AuthAside>
        </AuthBody>
      </>
    );
  }

  return (
    <>
      <AuthTitle title="Reset your password">We&apos;ll send a link to your email. It works for 15 minutes.</AuthTitle>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <AuthBody>
          {notice}
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" size="lg" className="mt-1 w-full" disabled={loading || limit.blocked}>
            {limit.blocked ? `Try again in ${countdown(limit.remaining)}` : "Send a reset link"}
          </Button>
          <Link href="/login" className={buttonClass("secondary", "lg", "w-full")}>
            Back to sign in
          </Link>
        </AuthBody>
      </form>
    </>
  );
}

const STEPS = [
  "Ask an admin of this install.",
  "They open Settings · Members, find you, and choose Make a reset link.",
  "Open the link they send you, and choose a new password.",
];

/** an install that sends no email: only an admin can make a reset link */
function AskAnAdmin() {
  const host = useHost();
  return (
    <AuthEditorial>
      <div className="flex max-w-[820px] flex-col gap-5 pt-8 lg:pt-20">
        <p className="text-[15px] font-medium leading-[1.45] text-n-text-2">Forgot your password?</p>
        <h1 className="text-5xl font-semibold leading-[1.02] tracking-[-0.03em] text-n-text-1 lg:text-[76px]">
          This install doesn&apos;t send email.
        </h1>
        <p className="text-lg leading-[1.35] text-n-text-2 lg:text-[22px]">
          So a reset link can&apos;t reach you. An admin of {host} can make you one.
        </p>
      </div>
      <div className="flex flex-col gap-12">
        <ol className="grid max-w-[1080px] gap-6 md:grid-cols-3 md:gap-10">
          {STEPS.map((step, i) => (
            <li key={step} className="flex flex-col gap-2.5 border-t border-n-line pt-4">
              <span className="text-[40px] font-semibold leading-[1.45] tracking-[-1px] text-n-text-1">{i + 1}</span>
              <span className="text-[15px] leading-[1.45] text-n-text-2">{step}</span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-5">
          <Link href="/login" className={buttonClass("primary", "lg", "h-10 text-[14px]")}>
            Back to sign in
          </Link>
          <span className="text-[13px] text-n-text-2">Remembered it? Sign in as usual.</span>
        </div>
      </div>
    </AuthEditorial>
  );
}
