"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { Button, buttonClass } from "@qbrix/ui/components/button";
import { TextField } from "@qbrix/ui/components/field";
import { Notice } from "@qbrix/ui/components/notice";
import { SkeletonText } from "@qbrix/ui/components/skeleton";
import { auth } from "@/lib/api/auth";
import { ApiError, type InviteValidationResponse } from "@/lib/api/types";
import { resolveApiError } from "@/lib/api/handle-error";
import { inviteUntil, roleLine, withArticle } from "./copy";
import { AuthBody, AuthTitle } from "./page";
import { useHost } from "./use-host";

export function Invite() {
  const token = useSearchParams().get("token");
  const [invite, setInvite] = useState<InviteValidationResponse | null>(null);
  const [broken, setBroken] = useState(!token);

  useEffect(() => {
    if (!token) return;
    // unknown, expired, used and revoked all answer one 404, by design
    auth
      .validateInvite(token)
      .then(setInvite)
      .catch(() => setBroken(true));
  }, [token]);

  if (broken) return <InviteBroken />;
  if (!invite) {
    return (
      <div className="flex flex-col gap-3" aria-busy>
        <SkeletonText type="lead" width={180} />
        <SkeletonText width={300} />
      </div>
    );
  }
  return <AcceptInvite token={token!} invite={invite} onBroken={() => setBroken(true)} />;
}

function AcceptInvite({
  token,
  invite,
  onBroken,
}: {
  token: string;
  invite: InviteValidationResponse;
  onBroken: () => void;
}) {
  const router = useRouter();
  const host = useHost();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await auth.acceptInvite(token, { name, password });
      router.replace("/login?invited=true");
    } catch (err) {
      // accept's 400s are the invite having gone since the page opened
      if (err instanceof ApiError && err.status === 400) onBroken();
      else setError(resolveApiError(err, "Joining didn't work.").message);
    } finally {
      setLoading(false);
    }
  }

  const join = `Join ${invite.workspace_name}`;
  const role = roleLine(invite.role);

  return (
    <>
      <AuthTitle title={join}>
        on {host}, as {withArticle(invite.role)}. This invite works until {inviteUntil(invite.expires_at)}.
      </AuthTitle>
      <form onSubmit={submit}>
        <AuthBody>
          {error && <Notice tone="no" icon={TriangleAlert} title={error} />}
          <TextField label="Email" type="email" readOnly value={invite.email} />
          <TextField
            label="Your name"
            autoComplete="name"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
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
          <Button type="submit" size="lg" className="mt-1 w-full" disabled={loading}>
            {join}
          </Button>
          {role && <p className="n-meta text-n-text-3">{role}</p>}
        </AuthBody>
      </form>
    </>
  );
}

function InviteBroken() {
  return (
    <>
      <AuthTitle title="This invite doesn't work any more">
        It may have expired, been used, or been revoked. Ask whoever invited you to send a new one.
      </AuthTitle>
      <AuthBody>
        <Link href="/login" className={buttonClass("secondary", "lg", "w-full")}>
          Sign in instead
        </Link>
      </AuthBody>
    </>
  );
}
