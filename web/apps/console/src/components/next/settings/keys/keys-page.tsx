"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useToast } from "@qbrix/ui/components/toast";
import { cn } from "@qbrix/ui/lib/utils";
import { Button } from "@qbrix/ui/next/button";
import { MonoField } from "@qbrix/ui/next/field";
import { Menu } from "@qbrix/ui/next/menu";
import { useMinute, useWorkspace } from "@/components/next/shell/data";
import { keys as keysApi, type KeyLabels } from "@/lib/api/keys";
import { queryKeys } from "@/lib/api/query-keys";
import { ApiError, type Key, type MintedKey } from "@/lib/api/types";
import { useApiErrorToast } from "@/lib/api/use-api-error-toast";
import { useAuth } from "@/lib/auth/context";
import { dated, labelRefusal, perEnvironment } from "@/lib/key/fact";
import { SecretLine, SecretPanel } from "../secret";
import { SettingsTitle } from "../settings-frame";

const ENVIRONMENTS = ["production", "staging", "development"];

type Open = { kind: "new" } | { kind: "rename" | "rotate" | "revoke"; id: string } | null;
type Shown = { id: string; secret: string; title: string };

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.keys });
}

function useWorkspaceName(): string | undefined {
  const { data } = useWorkspace();
  return data ? data.name || data.slug : undefined;
}

const named = (key: Key) => `${key.app} · ${key.environment}`;

export function KeysPage() {
  const { user } = useAuth();
  const read = useQuery({ queryKey: queryKeys.keys, queryFn: keysApi.list, enabled: !!user, staleTime: 0 });
  const [open, setOpen] = useState<Open>(null);
  const [shown, setShown] = useState<Shown[]>([]);
  const admin = user?.role === "admin";
  const list = read.data;

  const forget = (id: string) => setShown((all) => all.filter((one) => one.id !== id));
  // each secret stays until its own Done, so making another never takes an uncopied one away
  const reveal = ({ id, secret }: MintedKey, title: string) => {
    setShown((all) => [{ id, secret, title }, ...all.filter((one) => one.id !== id)]);
  };
  const close = () => setOpen(null);
  const startNew = () => setOpen({ kind: "new" });

  return (
    <>
      <SettingsTitle title="Keys">
        qbrix tells your app&rsquo;s code which option to show and learns from what happened: a key lets it ask for
        decisions and send outcomes, nothing more, so it is safe in a browser. Make one per app and environment, so
        each can be rotated or revoked alone. Agents use connections, not keys.
      </SettingsTitle>
      {list && (
        <div className="flex flex-col">
          <Facts list={list} admin={admin}>
            {list.length > 0 && open?.kind !== "new" && <NewKeyButton canEdit={admin} onClick={startNew} />}
          </Facts>
          {open?.kind === "new" && (
            <NewKey
              held={list.length}
              onCancel={close}
              onCreated={(key) => {
                reveal(key, `${named(key)} is ready. Copy its secret now; it won't be shown again.`);
                close();
              }}
            />
          )}
          {shown.map((one) => (
            <KeySecret key={one.id} shown={one} onDone={() => forget(one.id)} />
          ))}
          {list.length === 0 ? (
            open?.kind !== "new" && <NoKeys admin={admin} onNew={startNew} />
          ) : (
            <>
              <Table
                list={list}
                admin={admin}
                open={open}
                setOpen={setOpen}
                fresh={shown.map((one) => one.id)}
                onRotated={(key) => {
                  reveal(
                    key,
                    `${named(key)} has a new secret, and the old one no longer works. Copy it now; it won't be shown again.`,
                  );
                  close();
                }}
                onRevoked={(id) => {
                  forget(id);
                  close();
                }}
              />
              <p className="n-meta pt-3 text-n-text-3">
                A key&rsquo;s app and environment are labels: every key reaches the same loops. Its secret is shown
                once, when the key is created or rotated.
              </p>
            </>
          )}
        </div>
      )}
    </>
  );
}

function Facts({ list, admin, children }: { list: Key[]; admin: boolean; children: React.ReactNode }) {
  const notes = perEnvironment(list).map(({ environment, count }) => `${count} ${environment}`);
  if (!admin && list.length > 0) notes.push("Admins create and change keys");
  return (
    <div className="flex min-h-8 items-center gap-3 pb-4">
      <p className="n-body flex min-w-0 flex-1 flex-wrap items-center gap-x-2 text-n-text-2">
        <span className="font-medium text-n-text-1">
          {list.length === 0 ? "No keys yet" : `${list.length} ${list.length === 1 ? "key" : "keys"}`}
        </span>
        {notes.map((note) => (
          <span key={note} className="flex items-center gap-2">
            <span aria-hidden className="text-n-text-3">
              ·
            </span>
            {note}
          </span>
        ))}
      </p>
      {children}
    </div>
  );
}

function NewKeyButton({ canEdit, onClick }: { canEdit: boolean; onClick: () => void }) {
  return (
    <Button canEdit={canEdit} onClick={onClick}>
      <Plus size={14} />
      New key
    </Button>
  );
}

function NoKeys({ admin, onNew }: { admin: boolean; onNew: () => void }) {
  const workspace = useWorkspaceName();
  return (
    <div className="flex flex-col items-start gap-3 rounded-n-panel border border-dashed border-n-line p-6">
      <p className="n-body text-n-text-2">
        Your app&rsquo;s code needs a key before it can ask qbrix for decisions.{" "}
        {admin
          ? "Make one for the app and the environment it runs in; its secret is shown once."
          : `An admin of ${workspace ?? "this workspace"} can make one here.`}
      </p>
      <NewKeyButton canEdit={admin} onClick={onNew} />
    </div>
  );
}

function KeySecret({ shown, onDone }: { shown: Shown; onDone: () => void }) {
  return (
    <SecretPanel title={shown.title}>
      <SecretLine value={shown.secret} />
      <p className="n-meta font-medium text-n-text-2">In the app&rsquo;s environment</p>
      <SecretLine value={`QBRIX_API_KEY=${shown.secret}`} action="Copy line" />
      <p className="n-meta text-n-text-2">
        The SDKs read QBRIX_API_KEY. qbrix keeps only a hash of the secret, so it can&rsquo;t show it again; if
        it&rsquo;s lost, rotate the key.
      </p>
      <div>
        <Button variant="secondary" size="sm" onClick={onDone}>
          Done
        </Button>
      </div>
    </SecretPanel>
  );
}

function useLabels(initial: KeyLabels) {
  const [labels, setLabels] = useState(initial);
  const [refused, setRefused] = useState<Partial<KeyLabels>>({});
  const set = (field: keyof KeyLabels, value: string) => {
    setLabels((all) => ({ ...all, [field]: value }));
    setRefused((all) => ({ ...all, [field]: undefined }));
  };
  const check = (): KeyLabels | undefined => {
    const found = {
      app: labelRefusal(labels.app, "app"),
      environment: labelRefusal(labels.environment, "environment"),
    };
    setRefused(found);
    if (found.app || found.environment) return undefined;
    return { app: labels.app.trim(), environment: labels.environment.trim() };
  };
  const filled = labels.app.trim() !== "" && labels.environment.trim() !== "";
  return { labels, refused, set, check, filled };
}

type Labels = ReturnType<typeof useLabels>;

function LabelFields({ form, disabled, children }: { form: Labels; disabled: boolean; children?: React.ReactNode }) {
  return (
    <div className="grid grid-cols-2 items-start gap-3">
      <MonoField
        label="App"
        autoFocus
        value={form.labels.app}
        error={form.refused.app}
        disabled={disabled}
        onChange={(event) => form.set("app", event.target.value)}
      />
      <div className="flex flex-col gap-1.5">
        <MonoField
          label="Environment"
          value={form.labels.environment}
          error={form.refused.environment}
          disabled={disabled}
          onChange={(event) => form.set("environment", event.target.value)}
        />
        {children}
      </div>
    </div>
  );
}

function NewKey({
  held,
  onCancel,
  onCreated,
}: {
  held: number;
  onCancel: () => void;
  onCreated: (key: MintedKey) => void;
}) {
  const { user } = useAuth();
  const workspace = useWorkspaceName();
  const refresh = useRefresh();
  const showError = useApiErrorToast();
  const form = useLabels({ app: "", environment: "" });
  const [full, setFull] = useState(false);

  const create = useMutation({
    mutationFn: keysApi.create,
    // the answer carries the secret, so the mutation cache drops it as soon as it can
    gcTime: 0,
    onSuccess: (key) => {
      onCreated(key);
      create.reset();
      refresh();
    },
    // replaces the global toast: the plan's cap is said under the form
    onError: (error) => {
      if (error instanceof ApiError && error.code === "API_KEY_LIMIT_REACHED") setFull(true);
      else showError(error);
    },
  });

  const cap = user?.limits?.max_api_keys ?? held;

  return (
    <form
      className="mb-4 flex flex-col gap-3 rounded-n-panel border border-n-line bg-n-bg p-4"
      onSubmit={(event) => {
        event.preventDefault();
        setFull(false);
        const labels = form.check();
        if (labels) create.mutate(labels);
      }}
    >
      <p className="n-body font-medium text-n-text-1">New key</p>
      <LabelFields form={form} disabled={create.isPending}>
        <div className="flex gap-1.5">
          {ENVIRONMENTS.map((environment) => (
            <Button
              key={environment}
              variant="secondary"
              size="sm"
              aria-pressed={form.labels.environment === environment}
              className="aria-pressed:border-n-text-1"
              disabled={create.isPending}
              onClick={() => form.set("environment", environment)}
            >
              {environment}
            </Button>
          ))}
        </div>
      </LabelFields>
      <p className="n-meta text-n-text-3">
        Both are labels, up to 40 characters, that name where calls come from: pick an environment or type your own.
        Every key reaches the same loops.
      </p>
      {full && (
        <p role="alert" className="n-meta text-n-no-fg">
          {workspace ?? "This workspace"}&rsquo;s plan has room for {cap} {cap === 1 ? "key" : "keys"}. Revoke one to
          make another.
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={!form.filled || create.isPending}>
          {create.isPending ? "Creating…" : "Create key"}
        </Button>
        <Button variant="quiet" disabled={create.isPending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_164px_200px] items-center";
const ADMIN_COLUMNS = "grid grid-cols-[minmax(0,1fr)_164px_200px_84px] items-center";

function Table({
  list,
  admin,
  open,
  setOpen,
  fresh,
  onRotated,
  onRevoked,
}: {
  list: Key[];
  admin: boolean;
  open: Open;
  setOpen: (open: Open) => void;
  fresh: string[];
  onRotated: (key: MintedKey) => void;
  onRevoked: (id: string) => void;
}) {
  const now = useMinute();
  const columns = admin ? ADMIN_COLUMNS : COLUMNS;
  const close = () => setOpen(null);

  return (
    <div className="flex flex-col">
      <div className={cn(columns, "border-b border-n-line-2 pb-2 n-label font-normal text-n-text-3")}>
        <span>Key</span>
        <span>Created by</span>
        <span>Created</span>
      </div>
      {list.map((key) => {
        const asked = open && open.kind !== "new" && open.id === key.id ? open.kind : null;
        const { main, under } = dated(key, now);
        return (
          <div key={key.id} className="flex flex-col border-b border-n-line-2">
            {admin && asked === "rename" ? (
              <Rename found={key} onClose={close} />
            ) : (
              <div className={cn(columns, "min-h-[50px] py-2", fresh.includes(key.id) && "bg-n-new-bg")}>
                <span className="flex min-w-0 items-center gap-3 pr-3">
                  <span className="truncate n-body font-medium text-n-text-1">{key.app}</span>
                  <span className="max-w-[45%] shrink-0 truncate rounded-n-chip bg-n-fill-2 px-2 py-0.5 n-label font-normal text-n-text-2">
                    {key.environment}
                  </span>
                </span>
                <span className="truncate pr-3 n-meta text-n-text-2">{key.created_by?.name ?? "—"}</span>
                <span className="flex flex-col">
                  <span className="n-meta text-n-text-2">{main}</span>
                  {under && <span className="n-label font-normal text-n-text-3">{under}</span>}
                </span>
                {admin && (
                  <span className="flex items-center justify-end gap-1">
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Rotate ${named(key)}`}
                      onClick={() => setOpen({ kind: "rotate", id: key.id })}
                    >
                      Rotate
                    </Button>
                    <Menu
                      label={`More actions for ${named(key)}`}
                      items={[
                        { label: "Rename", onSelect: () => setOpen({ kind: "rename", id: key.id }) },
                        { label: "Revoke", tone: "danger", onSelect: () => setOpen({ kind: "revoke", id: key.id }) },
                      ]}
                    />
                  </span>
                )}
              </div>
            )}
            {admin && asked === "rotate" && <Rotate found={key} onCancel={close} onRotated={onRotated} />}
            {admin && asked === "revoke" && <Revoke found={key} onCancel={close} onRevoked={onRevoked} />}
          </div>
        );
      })}
    </div>
  );
}

function Rename({ found, onClose }: { found: Key; onClose: () => void }) {
  const refresh = useRefresh();
  const showError = useApiErrorToast();
  const form = useLabels({ app: found.app, environment: found.environment });
  const rename = useMutation({
    mutationFn: (labels: KeyLabels) => keysApi.rename(found.id, labels),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
    onError: (error) => {
      showError(error);
      refresh();
    },
  });

  return (
    <form
      className="my-1 flex flex-col gap-3 rounded-n-panel bg-n-bg p-3"
      onSubmit={(event) => {
        event.preventDefault();
        const labels = form.check();
        if (labels) rename.mutate(labels);
      }}
    >
      <LabelFields form={form} disabled={rename.isPending} />
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={!form.filled || rename.isPending}>
          Save
        </Button>
        <Button variant="quiet" disabled={rename.isPending} onClick={onClose}>
          Cancel
        </Button>
        <span className="n-meta text-n-text-3">Keeps the secret; calls carry on.</span>
      </div>
    </form>
  );
}

function Danger({
  title,
  action,
  pending,
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  action: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-col gap-2 rounded-n-panel bg-n-no-bg p-3">
      <p className="n-body font-medium text-n-no-fg">{title}</p>
      <p className="n-meta text-n-text-1">{children}</p>
      <div className="flex gap-2">
        <Button variant="secondary" className="text-n-no-fg" disabled={pending} onClick={onConfirm}>
          {action}
        </Button>
        <Button variant="quiet" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function Rotate({
  found,
  onCancel,
  onRotated,
}: {
  found: Key;
  onCancel: () => void;
  onRotated: (key: MintedKey) => void;
}) {
  const refresh = useRefresh();
  const showError = useApiErrorToast();
  const rotate = useMutation({
    mutationFn: () => keysApi.rotate(found.id),
    gcTime: 0,
    onSuccess: (key) => {
      onRotated(key);
      rotate.reset();
      refresh();
    },
    onError: (error) => {
      showError(error);
      refresh();
    },
  });

  return (
    <Danger
      title={`Rotate ${named(found)}?`}
      action="Rotate"
      pending={rotate.isPending}
      onConfirm={() => rotate.mutate()}
      onCancel={onCancel}
    >
      It gets a new secret, shown once. The old one stops working at once, on every server: {found.app}&rsquo;s calls
      from {found.environment} are refused until its environment has the new one.
    </Danger>
  );
}

function Revoke({
  found,
  onCancel,
  onRevoked,
}: {
  found: Key;
  onCancel: () => void;
  onRevoked: (id: string) => void;
}) {
  const refresh = useRefresh();
  const toast = useToast();
  const showError = useApiErrorToast();
  const revoke = useMutation({
    mutationFn: () => keysApi.revoke(found.id),
    onSuccess: async () => {
      toast.success(`Revoked ${named(found)}`);
      await refresh();
      onRevoked(found.id);
    },
    onError: (error) => {
      showError(error);
      refresh();
    },
  });

  return (
    <Danger
      title={`Revoke ${named(found)}?`}
      action="Revoke"
      pending={revoke.isPending}
      onConfirm={() => revoke.mutate()}
      onCancel={onCancel}
    >
      Its secret stops working at once, on every server, and the key leaves this list. It can&rsquo;t be brought back:
      a new key for {found.app} in {found.environment} gets a new secret.
    </Danger>
  );
}
