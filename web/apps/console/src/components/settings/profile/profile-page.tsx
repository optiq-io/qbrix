"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { useToast } from "@qbrix/ui/components/toast";
import { Button, buttonClass } from "@qbrix/ui/components/button";
import { TextField } from "@qbrix/ui/components/field";
import { StateBadge } from "@qbrix/ui/components/state";
import { useWorkspace } from "@/components/shell/data";
import { routes } from "@/config/routes";
import { auth } from "@/lib/api/auth";
import { ApiError, type User } from "@/lib/api/types";
import { useApiErrorToast } from "@/lib/api/use-api-error-toast";
import { useAuth } from "@/lib/auth/context";
import { activeAdmins, day, roleLabel } from "@/lib/member/member";
import { FactsLine, SettingRow } from "../facts-line";
import { useRoster } from "../member-data";
import { SettingsTitle } from "../settings-frame";

const MIN_PASSWORD = 8;

const wrongPassword = (error: unknown) => error instanceof ApiError && error.code === "INCORRECT_PASSWORD";

export function ProfilePage() {
  const { user } = useAuth();

  return (
    <>
      <SettingsTitle title="Profile">Only you see this page.</SettingsTitle>
      {user && (
        <div className="flex flex-col">
          <FactsLine
            facts={[user.name || user.email, roleLabel(user.role), `joined ${day(user.created_at, Date.now())}`]}
          />
          <SettingRow label="Name">
            <Rename key={user.name ?? ""} user={user} />
          </SettingRow>
          <SettingRow label="Email">
            <span className="flex items-center gap-2 pt-1.5">
              <span className="n-body text-n-text-1">{user.email}</span>
              {user.email_verified && <StateBadge state="ok">Verified</StateBadge>}
            </span>
          </SettingRow>
          <SettingRow label="Password">
            <ChangePassword />
          </SettingRow>
          <SettingRow label="Account">
            <Account user={user} />
          </SettingRow>
        </div>
      )}
    </>
  );
}

function Rename({ user }: { user: User }) {
  const { updateUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user.name ?? "");
  const changed = name.trim() !== "" && name.trim() !== (user.name ?? "");

  const save = useMutation({
    mutationFn: () => auth.updateProfile({ name: name.trim() }),
    onSuccess: (saved) => {
      updateUser(saved);
      toast.success("Your name is saved");
    },
  });

  return (
    <form
      className="flex items-start gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (changed) save.mutate();
      }}
    >
      <TextField
        label="Name"
        hideLabel
        className="w-72"
        value={name}
        maxLength={64}
        autoComplete="name"
        disabled={save.isPending}
        onChange={(event) => setName(event.target.value)}
      />
      <Button type="submit" variant="secondary" disabled={!changed || save.isPending}>
        {save.isPending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}

function ChangePassword() {
  const toast = useToast();
  const showError = useApiErrorToast();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [refused, setRefused] = useState<{ current?: string; next?: string }>({});

  const close = () => {
    setOpen(false);
    setCurrent("");
    setNext("");
    setRefused({});
  };

  const change = useMutation({
    mutationFn: () => auth.changePassword({ current_password: current, new_password: next }),
    onSuccess: () => {
      close();
      toast.success("Your password is changed");
    },
    onError: (error) => {
      if (wrongPassword(error)) setRefused({ current: "That isn't your current password." });
      else showError(error);
    },
  });

  if (!open) {
    return (
      <div className="pt-0.5">
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Change password
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex w-72 flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (Array.from(next).length < MIN_PASSWORD) {
          setRefused({ next: `At least ${MIN_PASSWORD} characters.` });
          return;
        }
        change.mutate();
      }}
    >
      <TextField
        label="Current password"
        type="password"
        autoComplete="current-password"
        autoFocus
        value={current}
        error={refused.current}
        disabled={change.isPending}
        onChange={(event) => {
          setCurrent(event.target.value);
          setRefused((was) => ({ ...was, current: undefined }));
        }}
      />
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        placeholder={`At least ${MIN_PASSWORD} characters`}
        value={next}
        error={refused.next}
        disabled={change.isPending}
        onChange={(event) => {
          setNext(event.target.value);
          setRefused((was) => ({ ...was, next: undefined }));
        }}
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={!current || !next || change.isPending}>
          {change.isPending ? "Changing…" : "Change password"}
        </Button>
        <Button variant="quiet" disabled={change.isPending} onClick={close}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Account({ user }: { user: User }) {
  const { data: workspace } = useWorkspace();
  const { data: everyone } = useRoster();
  const [open, setOpen] = useState(false);
  const name = workspace?.name ?? "this workspace";
  const onlyAdmin = user.role === "admin" && everyone !== undefined && activeAdmins(everyone) <= 1;

  if (onlyAdmin) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-n-panel bg-n-fill-1 p-3">
        <p className="n-body font-medium text-n-text-1">You&rsquo;re {name}&rsquo;s only admin</p>
        <p className="n-meta text-n-text-2">
          Make someone else an admin in Members before you delete your account, so the workspace still has someone who
          can manage it.
        </p>
        <Link href={routes.workspaceSettings("members")} className={buttonClass("secondary", "sm")}>
          Open Members
        </Link>
      </div>
    );
  }

  return (
    <>
      <p className="n-meta pt-1.5 text-n-text-2">Deleting your account takes you out of {name}.</p>
      {open ? (
        <DeleteAccount onCancel={() => setOpen(false)} />
      ) : (
        <div>
          <Button variant="secondary" className="text-n-no-fg" onClick={() => setOpen(true)}>
            Delete account
          </Button>
        </div>
      )}
    </>
  );
}

function DeleteAccount({ onCancel }: { onCancel: () => void }) {
  const { logout } = useAuth();
  const { data: workspace } = useWorkspace();
  const showError = useApiErrorToast();
  const [password, setPassword] = useState("");
  const [refused, setRefused] = useState<string>();

  const remove = useMutation({
    mutationFn: () => auth.deleteAccount({ password }),
    onSuccess: async () => {
      await logout();
      window.location.href = routes.login;
    },
    onError: (error) => {
      if (wrongPassword(error)) setRefused("That isn't your password.");
      else showError(error);
    },
  });

  return (
    <form
      className="flex flex-col gap-2 rounded-n-panel bg-n-no-bg p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (password) remove.mutate();
      }}
    >
      <p className="n-body font-medium text-n-no-fg">Delete your account?</p>
      <p className="n-meta text-n-text-1">
        You leave {workspace?.name ?? "the workspace"} and can&rsquo;t sign in with this account again. Your connections
        end with it. Type your password to confirm.
      </p>
      <TextField
        label="Password"
        type="password"
        autoComplete="current-password"
        autoFocus
        className="w-72"
        value={password}
        error={refused}
        disabled={remove.isPending}
        onChange={(event) => {
          setPassword(event.target.value);
          setRefused(undefined);
        }}
      />
      <div className="flex gap-2">
        <Button type="submit" variant="secondary" className="text-n-no-fg" disabled={!password || remove.isPending}>
          {remove.isPending ? "Deleting…" : "Delete account"}
        </Button>
        <Button variant="quiet" disabled={remove.isPending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
