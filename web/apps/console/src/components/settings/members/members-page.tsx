"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Mail, Search, UserPlus } from "lucide-react";
import { useToast } from "@qbrix/ui/components/toast";
import { cn } from "@qbrix/ui/lib/utils";
import { Button } from "@qbrix/ui/components/button";
import { Menu } from "@qbrix/ui/components/menu";
import { Segmented } from "@qbrix/ui/components/segmented";
import { Consequence } from "@qbrix/ui/components/staged";
import { StateBadge } from "@qbrix/ui/components/state";
import { useMinute } from "@/components/shell/data";
import { auth } from "@/lib/api/auth";
import type { Invite, User } from "@/lib/api/types";
import { useApiErrorToast } from "@/lib/api/use-api-error-toast";
import { useAuth } from "@/lib/auth/context";
import { useDeployment } from "@/lib/deployment";
import { useEntitlements } from "@/lib/entitlements";
import {
  FILTERS,
  counts,
  ends,
  inFilter,
  initial,
  joined,
  matches,
  roleLabel,
  roster,
  type MemberFilter,
  type Role,
  type RosterEntry,
} from "@/lib/member/member";
import { Danger } from "../danger";
import { usePendingInvites, useRefreshMembers, useRoster } from "../member-data";
import { SettingsTitle } from "../settings-frame";
import { InviteLine, InviteMade, type Made } from "./invite-line";
import { ResetLinkMade, type ResetMade } from "./reset-link";
import { RoleMenu } from "./role-menu";

type Ask = "deactivate" | "resend" | "revoke";
type Open = { kind: "invite" } | { kind: Ask; id: string } | null;

const FILTER_LABELS: Record<MemberFilter, string> = {
  everyone: "Everyone",
  admin: "Admins",
  member: "Members",
  viewer: "Viewers",
  deactivated: "Deactivated",
  invited: "Invited",
};

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_120px_120px] items-center gap-4";
const ADMIN_COLUMNS = "grid grid-cols-[minmax(0,1fr)_120px_120px_120px] items-center gap-4";

const nameOf = (user: User) => user.name || user.email;
const article = (role: string) => (role === "admin" ? "an" : "a");

export function MembersPage() {
  const { user } = useAuth();
  const admin = user?.role === "admin";
  const now = useMinute();
  const people = useRoster();
  const invites = usePendingInvites(admin);
  const [filter, setFilter] = useState<MemberFilter>("everyone");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Open>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [reset, setReset] = useState<ResetMade | null>(null);

  const loaded = people.data && (!admin || invites.data);
  const entries = loaded ? roster(people.data!, admin ? invites.data! : [], now) : [];
  const tally = counts(entries, query);
  const shown = entries.filter((entry) => inFilter(entry, filter) && matches(entry, query));
  const filters = FILTERS.filter((one) => admin || one !== "invited");

  return (
    <>
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <SettingsTitle title="Members">
            Everyone in the workspace and what they may do. Admins manage members, keys, alerts and GitHub; members
            change loops and metrics; viewers read.
          </SettingsTitle>
        </div>
        {open?.kind !== "invite" && (
          <Button canEdit={admin} onClick={() => setOpen({ kind: "invite" })}>
            <UserPlus size={14} />
            Invite
          </Button>
        )}
      </div>

      {loaded && (
        <div className="flex flex-col">
          <div className="flex items-center gap-3 pb-4">
            <Segmented
              boxed
              label="Show"
              value={filter}
              options={filters.map((one) => ({ value: one, label: FILTER_LABELS[one], count: tally[one] }))}
              onChange={setFilter}
            />
            <span className="flex-1" />
            <label className="relative block w-52">
              <Search
                size={13}
                aria-hidden
                className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-n-text-3"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Name or email"
                aria-label="Search members by name or email"
                className="n-meta h-7 w-full rounded-n-control border border-n-line bg-transparent pl-7 pr-2 text-n-text-1 placeholder:text-n-text-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-n-ink"
              />
            </label>
          </div>

          {admin && open?.kind === "invite" && (
            <InviteLine
              onCancel={() => setOpen(null)}
              onMade={(one) => {
                setMade(one);
                setOpen(null);
              }}
            />
          )}
          {made && <InviteMade made={made} onDone={() => setMade(null)} />}
          {reset && <ResetLinkMade made={reset} onDone={() => setReset(null)} />}

          <Roster
            entries={shown}
            people={people.data!}
            admin={admin}
            self={user?.id}
            now={now}
            sinceLabel={filter === "invited" ? "Ends" : "Since"}
            open={open}
            setOpen={setOpen}
            onResent={(one) => {
              setMade(one);
              setOpen(null);
            }}
            onReset={setReset}
          />

          {shown.length === 0 && query.trim() ? (
            <p className="n-body py-6 text-n-text-2">
              No one matches &ldquo;{query.trim()}&rdquo;.{" "}
              <button
                type="button"
                onClick={() => setQuery("")}
                className="text-n-text-1 underline-offset-2 hover:underline"
              >
                Clear the search.
              </button>
            </p>
          ) : (
            <p className="n-meta pt-3 text-n-text-3">
              {shown.length} of {entries.length} · {admin ? "invites first, then people by name." : "by name."}
              {admin && " A new role applies as soon as it’s picked."}
              {filter === "invited" &&
                " An invite’s link works for 72 hours. One that has ended stays here until it’s resent or revoked."}
            </p>
          )}
        </div>
      )}
    </>
  );
}

function Roster({
  entries,
  people,
  admin,
  self,
  now,
  sinceLabel,
  open,
  setOpen,
  onResent,
  onReset,
}: {
  entries: RosterEntry[];
  people: User[];
  admin: boolean;
  self: string | undefined;
  now: number;
  sinceLabel: string;
  open: Open;
  setOpen: (open: Open) => void;
  onResent: (made: Made) => void;
  onReset: (made: ResetMade) => void;
}) {
  const columns = admin ? ADMIN_COLUMNS : COLUMNS;
  const asked = (id: string): Ask | null => (open && open.kind !== "invite" && open.id === id ? open.kind : null);
  const close = () => setOpen(null);

  if (entries.length === 0) return null;

  return (
    <div className="flex flex-col">
      <div className={cn(columns, "border-b border-n-line-2 pb-2 n-label font-normal text-n-text-3")}>
        <span>Name</span>
        <span>Role</span>
        <span>{sinceLabel}</span>
      </div>
      {entries.map((entry) =>
        entry.kind === "invite" ? (
          <InviteRow
            key={`invite-${entry.invite.id}`}
            entry={entry}
            inviter={people.find((one) => one.id === entry.invite.invited_by)}
            columns={columns}
            now={now}
            asked={asked(entry.invite.id)}
            setOpen={setOpen}
            onClose={close}
            onResent={onResent}
          />
        ) : (
          <PersonRow
            key={entry.user.id}
            user={entry.user}
            self={entry.user.id === self}
            admin={admin}
            columns={columns}
            now={now}
            asked={asked(entry.user.id)}
            setOpen={setOpen}
            onClose={close}
            onReset={onReset}
          />
        ),
      )}
    </div>
  );
}

function Who({ mark, name, tags, under }: { mark: React.ReactNode; name: string; tags: string[]; under: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {mark}
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate n-body font-medium text-n-text-1">{name}</span>
          {tags.map((tag) => (
            <StateBadge key={tag}>{tag}</StateBadge>
          ))}
        </span>
        <span className="truncate n-meta text-n-text-3">{under}</span>
      </span>
    </span>
  );
}

function PersonRow({
  user,
  self,
  admin,
  columns,
  now,
  asked,
  setOpen,
  onClose,
  onReset,
}: {
  user: User;
  self: boolean;
  admin: boolean;
  columns: string;
  now: number;
  asked: Ask | null;
  setOpen: (open: Open) => void;
  onClose: () => void;
  onReset: (made: ResetMade) => void;
}) {
  const { hasRBAC } = useEntitlements();
  const { emailEnabled } = useDeployment();
  const refresh = useRefreshMembers();
  const toast = useToast();
  const showError = useApiErrorToast();
  const who = nameOf(user);

  const role = useMutation({
    mutationFn: (next: Role) => auth.updateUserRole(user.id, next),
    onSuccess: (_, next) => toast.success(`${who} is now ${article(next)} ${roleLabel(next).toLowerCase()}`),
    onError: (error) => showError(error),
    onSettled: () => refresh(),
  });
  const status = useMutation({
    mutationFn: (active: boolean) => auth.updateUserStatus(user.id, { is_active: active }),
    onSuccess: (_, active) => {
      toast.success(active ? `${who} can sign in again` : `Deactivated ${who}`);
      onClose();
    },
    onError: (error) => showError(error),
    onSettled: () => refresh(),
  });
  const resetLink = useMutation({
    mutationFn: () => auth.makeResetLink(user.id),
    gcTime: 0,
    onSuccess: (link) => {
      onReset({ who, link });
      resetLink.reset();
    },
    onError: (error) => showError(error),
  });

  const tags = [self && "You", !user.is_active && "Deactivated"].filter((tag): tag is string => !!tag);
  const manage = admin && !self;

  return (
    <div className="flex flex-col border-b border-n-line-2">
      <div className={cn(columns, "min-h-[50px] py-2")}>
        <Who
          mark={
            <span
              aria-hidden
              className="flex size-6 shrink-0 items-center justify-center rounded-n-chip bg-n-fill-2 n-label font-semibold text-n-text-2"
            >
              {initial(user)}
            </span>
          }
          name={who}
          tags={tags}
          under={user.email}
        />
        <span>
          {manage && user.is_active && hasRBAC ? (
            <RoleMenu role={user.role} who={who} pending={role.isPending} onPick={(next) => role.mutate(next)} />
          ) : (
            <span className={cn("n-meta", user.is_active ? "text-n-text-1" : "text-n-text-3")}>
              {roleLabel(user.role)}
            </span>
          )}
        </span>
        <span className="n-meta text-n-text-2">{joined(user, now)}</span>
        {admin && (
          <span className="flex items-center justify-end gap-1">
            {manage &&
              (user.is_active ? (
                <Menu
                  label={`More actions for ${who}`}
                  items={[
                    { label: "Make a reset link", canEdit: !emailEnabled, onSelect: () => resetLink.mutate() },
                    { label: "Deactivate", tone: "danger", onSelect: () => setOpen({ kind: "deactivate", id: user.id }) },
                  ]}
                />
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={status.isPending}
                  onClick={() => status.mutate(true)}
                >
                  Reactivate
                </Button>
              ))}
          </span>
        )}
      </div>
      {manage && asked === "deactivate" && (
        <Danger
          title={`Deactivate ${who}?`}
          action="Deactivate"
          pending={status.isPending}
          onConfirm={() => status.mutate(false)}
          onCancel={onClose}
        >
          {who} can&rsquo;t sign in from now on, and their connections stop acting for them. What they did stays in
          history, and keys they made keep working: keys belong to the workspace. Reactivate brings them back as{" "}
          {article(user.role)} {roleLabel(user.role).toLowerCase()}.
        </Danger>
      )}
    </div>
  );
}

function InviteRow({
  entry,
  inviter,
  columns,
  now,
  asked,
  setOpen,
  onClose,
  onResent,
}: {
  entry: { invite: Invite; ended: boolean };
  inviter: User | undefined;
  columns: string;
  now: number;
  asked: Ask | null;
  setOpen: (open: Open) => void;
  onClose: () => void;
  onResent: (made: Made) => void;
}) {
  const { invite } = entry;
  const refresh = useRefreshMembers();
  const toast = useToast();
  const showError = useApiErrorToast();

  const revoke = useMutation({
    mutationFn: () => auth.revokeInvite(invite.id),
    onSuccess: () => {
      toast.success(`Revoked ${invite.email}'s invite`);
      onClose();
    },
    onError: (error) => showError(error),
    onSettled: () => refresh(),
  });
  const resend = useMutation({
    mutationFn: () => auth.resendInvite(invite.id),
    gcTime: 0,
    onSuccess: (fresh) => {
      onResent({ invite: fresh, resent: true });
      resend.reset();
    },
    onError: (error) => showError(error),
    onSettled: () => refresh(),
  });

  return (
    <div className="flex flex-col border-b border-n-line-2">
      <div className={cn(columns, "min-h-[50px] py-2")}>
        <Who
          mark={
            <span
              aria-hidden
              className="flex size-6 shrink-0 items-center justify-center rounded-n-chip border border-n-line text-n-text-3"
            >
              <Mail size={12} />
            </span>
          }
          name={invite.email}
          tags={["Invited"]}
          under={inviter ? `Invited by ${nameOf(inviter)}` : "Invited by —"}
        />
        <span className="n-meta text-n-text-1">{roleLabel(invite.role)}</span>
        <span className={cn("n-meta", entry.ended ? "text-n-no-fg" : "text-n-text-2")}>{ends(entry, now)}</span>
        <span className="flex items-center justify-end gap-1">
          <Button variant="secondary" size="sm" onClick={() => setOpen({ kind: "resend", id: invite.id })}>
            Resend
          </Button>
          <Menu
            label={`More actions for ${invite.email}'s invite`}
            items={[{ label: "Revoke", tone: "danger", onSelect: () => setOpen({ kind: "revoke", id: invite.id }) }]}
          />
        </span>
      </div>
      {asked === "resend" && (
        <Consequence
          className="mb-3 bg-n-fill-1 p-3"
          title={`Send ${invite.email} a new invite?`}
          action={
            <span className="flex gap-2">
              <Button disabled={resend.isPending} onClick={() => resend.mutate()}>
                {resend.isPending ? "Sending…" : "Resend"}
              </Button>
              <Button variant="quiet" disabled={resend.isPending} onClick={onClose}>
                Cancel
              </Button>
            </span>
          }
        >
          The old link stops working, and the new one works for 72 hours. It counts toward the workspace&rsquo;s daily
          invites.
        </Consequence>
      )}
      {asked === "revoke" && (
        <Danger
          title={`Revoke ${invite.email}'s invite?`}
          action="Revoke"
          pending={revoke.isPending}
          onConfirm={() => revoke.mutate()}
          onCancel={onClose}
        >
          The link stops working at once. You can invite them again; that counts toward the workspace&rsquo;s daily
          invites.
        </Danger>
      )}
    </div>
  );
}
