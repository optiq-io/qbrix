"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@qbrix/ui/components/button";
import { TextField } from "@qbrix/ui/components/field";
import { Picker } from "@qbrix/ui/components/picker";
import { auth } from "@/lib/api/auth";
import { ApiError, type Invite } from "@/lib/api/types";
import { useApiErrorToast } from "@/lib/api/use-api-error-toast";
import { useDeployment } from "@/lib/deployment";
import { ROLES, inviteRefusal, roleLabel, worksUntil, type Role } from "@/lib/member/member";
import { SecretLine, SecretPanel } from "../secret";
import { useRefreshMembers } from "../member-data";

/** an invite the API just made: its link is in this answer only */
export type Made = { invite: Invite; resent: boolean };

export function InviteLine({ onCancel, onMade }: { onCancel: () => void; onMade: (made: Made) => void }) {
  const refresh = useRefreshMembers();
  const showError = useApiErrorToast();
  const { emailEnabled } = useDeployment();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [refused, setRefused] = useState<string>();

  const send = useMutation({
    mutationFn: () => auth.createInvite({ email: email.trim(), role }),
    gcTime: 0,
    onSuccess: (invite) => {
      onMade({ invite, resent: false });
      send.reset();
      refresh();
    },
    onError: (error) => {
      const said = error instanceof ApiError ? inviteRefusal(error.code, email.trim(), error.detail) : undefined;
      if (said) setRefused(said);
      else showError(error);
    },
  });

  return (
    <form
      className="mb-4 flex flex-col gap-3 rounded-n-panel border border-n-line bg-n-bg p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (email.trim()) send.mutate();
      }}
    >
      <div className="flex items-end gap-3">
        <TextField
          label="Email"
          type="email"
          autoFocus
          autoComplete="off"
          className="min-w-0 flex-1"
          value={email}
          error={refused}
          disabled={send.isPending}
          onChange={(event) => {
            setEmail(event.target.value);
            setRefused(undefined);
          }}
        />
        <Picker
          label="Role"
          className="w-40"
          value={role}
          options={ROLES.map(({ value, label }) => ({ value, label }))}
          onChange={(value) => {
            setRole(value);
            setRefused(undefined);
          }}
        />
        <Button type="submit" disabled={!email.trim() || send.isPending}>
          {send.isPending ? "Sending…" : "Send invite"}
        </Button>
        <Button variant="quiet" disabled={send.isPending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <p className="n-meta text-n-text-3">
        {emailEnabled ? "They get an email with a link" : "You get a link to send them"} that works for 72 hours, and
        they join as {article(role)} {roleLabel(role).toLowerCase()}.
        A member changes loops and metrics; an admin also manages members, keys, alerts and GitHub; a viewer only reads.
      </p>
    </form>
  );
}

const article = (role: Role) => (role === "admin" ? "an" : "a");

export function InviteMade({ made, onDone }: { made: Made; onDone: () => void }) {
  const { emailEnabled } = useDeployment();
  const { invite, resent } = made;
  const url = invite.invite_url ?? "";
  const role = invite.role as Role;
  const until = worksUntil(invite);

  const title = !emailEnabled
    ? `Send ${invite.email} this link yourself`
    : resent
      ? `Sent ${invite.email} a new invite`
      : `Invited ${invite.email} as ${article(role)} ${roleLabel(role).toLowerCase()}`;

  return (
    <SecretPanel title={title}>
      <p className="n-meta text-n-text-2">
        {emailEnabled
          ? `qbrix emailed them a link that works until ${until}. You can also send it yourself; it isn't shown again.`
          : `This install doesn't send email, so the link is the invite. It works until ${until}, and isn't shown again.`}
      </p>
      <SecretLine value={url} action="Copy link" />
      <div>
        <Button variant="secondary" size="sm" onClick={onDone}>
          Done
        </Button>
      </div>
    </SecretPanel>
  );
}
