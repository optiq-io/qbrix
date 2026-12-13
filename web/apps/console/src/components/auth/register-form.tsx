"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { Button, buttonClass } from "@qbrix/ui/components/button";
import { TextField } from "@qbrix/ui/components/field";
import { Notice } from "@qbrix/ui/components/notice";
import { useAuth } from "@/lib/auth/context";
import { safeRedirect, withRedirect } from "@/lib/auth/redirect";
import { useDeployment } from "@/lib/deployment";
import { auth } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/types";
import { resolveApiError } from "@/lib/api/handle-error";
import { countdown } from "./copy";
import { AsideButton, AsideLink, AuthAside, AuthBody, AuthPage, AuthTitle } from "./page";
import { TooManyTries } from "./too-many-tries";
import { useHost } from "./use-host";
import { useRetryAfter } from "./use-retry-after";

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 64);
}

export function Register() {
  const params = useSearchParams();
  const { signupOpen, firstUser, isLoading } = useDeployment();
  const [closed, setClosed] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const redirect = safeRedirect(params.get("redirect"));
  const loginHref = withRedirect("/login", redirect);

  if (isLoading) return <AuthPage />;
  if (closed || !signupOpen) {
    return (
      <AuthPage>
        <SignupClosed loginHref={loginHref} />
      </AuthPage>
    );
  }
  if (sentTo) {
    return (
      <AuthPage>
        <CheckYourEmail email={sentTo} redirect={redirect} onStartAgain={() => setSentTo(null)} />
      </AuthPage>
    );
  }
  return (
    <AuthPage line>
      <RegisterForm
        firstUser={firstUser}
        redirect={redirect}
        loginHref={loginHref}
        onClosed={() => setClosed(true)}
        onSent={setSentTo}
      />
    </AuthPage>
  );
}

function RegisterForm({
  firstUser,
  redirect,
  loginHref,
  onClosed,
  onSent,
}: {
  firstUser: boolean;
  redirect: string;
  loginHref: string;
  onClosed: () => void;
  onSent: (email: string) => void;
}) {
  const router = useRouter();
  const host = useHost();
  const { register } = useAuth();
  const limit = useRetryAfter();

  const [name, setName] = useState("");
  const [workspace, setWorkspace] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [taken, setTaken] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setTaken(false);
    setLoading(true);
    try {
      const user = await register(name, email, password, workspace || undefined, slug || undefined, redirect);
      // an install that sends no email creates the account verified
      if (user.email_verified) router.replace(withRedirect("/login?registered=true", redirect));
      else onSent(email);
    } catch (err) {
      if (limit.capture(err)) return;
      if (err instanceof ApiError && err.code === "SIGNUP_CLOSED") onClosed();
      else if (err instanceof ApiError && err.code === "USER_ALREADY_EXISTS") setTaken(true);
      else setError(resolveApiError(err, "Creating the account didn't work.").message);
    } finally {
      setLoading(false);
    }
  }

  const action = firstUser ? "Set up qbrix" : "Create account";

  return (
    <>
      <AuthTitle title={firstUser ? "Set up qbrix" : "Create your account"}>
        {firstUser
          ? `on ${host}. You'll be its admin, and sign-up closes after you.`
          : `and a workspace on ${host}`}
      </AuthTitle>
      <form onSubmit={submit}>
        <AuthBody>
          {limit.blocked ? (
            <TooManyTries />
          ) : (
            error && <Notice tone="no" icon={TriangleAlert} title={error} />
          )}
          <TextField
            label="Your name"
            autoComplete="name"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            label="Workspace"
            autoComplete="organization"
            required
            value={workspace}
            onChange={(e) => {
              setWorkspace(e.target.value);
              if (!slugTouched) setSlug(toSlug(e.target.value));
            }}
          />
          <TextField
            label="Workspace URL"
            required
            hint="Lowercase letters, numbers and dashes."
            value={slug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(toSlug(e.target.value));
            }}
          />
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            required
            value={email}
            error={taken ? "This email already has an account." : undefined}
            onChange={(e) => {
              setEmail(e.target.value);
              setTaken(false);
            }}
          />
          <TextField
            label="Password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            hint="At least 8 characters."
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" size="lg" className="mt-1 w-full" disabled={loading || limit.blocked}>
            {limit.blocked ? `Try again in ${countdown(limit.remaining)}` : action}
          </Button>
          {!firstUser && (
            <AuthAside>
              Have an account? <AsideLink href={loginHref}>Sign in</AsideLink>
            </AuthAside>
          )}
        </AuthBody>
      </form>
    </>
  );
}

function SignupClosed({ loginHref }: { loginHref: string }) {
  const host = useHost();
  return (
    <>
      <AuthTitle title="Sign-up is closed">on {host}. You join it by invite.</AuthTitle>
      <AuthBody>
        <p className="text-[14px] leading-[1.5] text-n-text-2">
          Ask an admin of this install to invite you from Settings · Members. Their invite brings you into their
          workspace.
        </p>
        <Link href={loginHref} className={buttonClass("secondary", "lg", "mt-1 w-full")}>
          Sign in instead
        </Link>
      </AuthBody>
    </>
  );
}

function CheckYourEmail({
  email,
  redirect,
  onStartAgain,
}: {
  email: string;
  redirect: string;
  onStartAgain: () => void;
}) {
  const limit = useRetryAfter();
  const [sending, setSending] = useState(false);
  const [resent, setResent] = useState(false);

  async function resend() {
    setSending(true);
    try {
      await auth.resendVerification(email, redirect);
    } catch (err) {
      limit.capture(err);
    } finally {
      setResent(true);
      setSending(false);
    }
  }

  return (
    <>
      <AuthTitle title="Check your email">
        We sent a link to {email}. Open it to verify your address. It works for 24 hours.
      </AuthTitle>
      <AuthBody>
        {limit.blocked && <TooManyTries />}
        <Button
          variant="secondary"
          size="lg"
          className="w-full"
          onClick={resend}
          disabled={sending || limit.blocked || (resent && !limit.blocked)}
        >
          {limit.blocked
            ? `Try again in ${countdown(limit.remaining)}`
            : resent
              ? "Sent. Check your inbox."
              : "Send a new link"}
        </Button>
        <AuthAside>
          Wrong address? <AsideButton onClick={onStartAgain}>Start again</AsideButton>
        </AuthAside>
      </AuthBody>
    </>
  );
}
