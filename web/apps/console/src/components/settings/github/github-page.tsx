"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, CloudOff, Eye, EyeOff, Github, Hourglass, Loader, WifiOff, type LucideIcon } from "lucide-react";
import { Button, buttonClass } from "@qbrix/ui/components/button";
import { TextField } from "@qbrix/ui/components/field";
import { Notice as SharedNotice } from "@qbrix/ui/components/notice";
import { useMinute, useWorkspace } from "@/components/shell/data";
import { github as githubApi } from "@/lib/api/github";
import { queryKeys } from "@/lib/api/query-keys";
import type { GitHub } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/context";
import {
  isOutcome,
  mentionsLine,
  organisationRefusal,
  reach,
  returnNotice,
  setUpLine,
  shape,
  type Notice as NoticeText,
  type Outcome,
  type Tone,
} from "@/lib/github/fact";
import { Danger } from "../danger";
import { SettingsTitle } from "../settings-frame";

const POLL_MS = 30_000;
const SETTLING_POLL_MS = 5_000;
const SETTLING_MS = 60_000;

type Gone = { owner: string; appSettingsUrl: string };

function useWorkspaceName(): string {
  const { data } = useWorkspace();
  return data ? data.name || data.slug : "this workspace";
}

/** how GitHub sent the admin back, read once: the address loses it, so a reload doesn't say it again */
function useReturn(): { outcome: Outcome | null; settling: boolean; forget: () => void } {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [outcome, setOutcome] = useState<Outcome | null>(() => {
    const value = params.get("github");
    return isOutcome(value) ? value : null;
  });
  const [settling, setSettling] = useState(outcome !== null);

  useEffect(() => {
    if (params.has("github")) router.replace(pathname, { scroll: false });
  }, [params, pathname, router]);

  useEffect(() => {
    if (!settling) return;
    const id = window.setTimeout(() => setSettling(false), SETTLING_MS);
    return () => window.clearTimeout(id);
  }, [settling]);

  return { outcome, settling, forget: () => setOutcome(null) };
}

/** GitHub's manifest flow takes a browser form post, so the page leaves for GitHub in the same tab */
function postManifest(action: string, manifest: Record<string, unknown>) {
  const form = document.createElement("form");
  form.method = "post";
  form.action = action;
  form.style.display = "none";
  const field = document.createElement("input");
  field.type = "hidden";
  field.name = "manifest";
  field.value = JSON.stringify(manifest);
  form.appendChild(field);
  document.body.appendChild(form);
  form.submit();
}

export function GitHubPage() {
  const { user } = useAuth();
  const admin = user?.role === "admin";
  const workspace = useWorkspaceName();
  const back = useReturn();
  const [gone, setGone] = useState<Gone | null>(null);
  const read = useQuery({
    queryKey: queryKeys.github,
    queryFn: githubApi.get,
    enabled: !!user,
    staleTime: 0,
    refetchInterval: back.settling ? SETTLING_POLL_MS : POLL_MS,
  });
  const found = read.data;

  const notice = back.outcome && returnNotice(back.outcome, { owner: found?.owner ?? workspace, workspace });
  const awaitingOwner = back.outcome === "requested" && found && shape(found) !== "connected";

  return (
    <>
      {notice && <Notice {...notice} />}
      {gone && (
        <div className="flex flex-col gap-3">
          <Notice
            tone="ok"
            title={`GitHub is disconnected. Delete ${gone.owner}'s app on GitHub to finish.`}
            body="Mentions already in loops' histories stay."
          />
          <OutLink href={gone.appSettingsUrl}>Open the app&rsquo;s settings on GitHub</OutLink>
        </div>
      )}
      <SettingsTitle title="GitHub">
        qbrix reads the pull requests and commits that mention a loop, so the loop&rsquo;s history shows the code that
        changed it. It keeps their titles, authors, states and times. It never reads files: the app&rsquo;s read access
        to contents is only so commits link.
      </SettingsTitle>
      {found &&
        (awaitingOwner ? (
          <WhatItReads />
        ) : (
          <Body
            found={found}
            admin={admin}
            workspace={workspace}
            onGone={(disconnected) => {
              back.forget();
              setGone(disconnected);
            }}
            onConnecting={() => setGone(null)}
          />
        ))}
    </>
  );
}

function Body({
  found,
  admin,
  workspace,
  onGone,
  onConnecting,
}: {
  found: GitHub;
  admin: boolean;
  workspace: string;
  onGone: (gone: Gone) => void;
  onConnecting: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const disconnect = useDisconnect(found, (gone) => {
    setAsking(false);
    onGone(gone);
  });

  const confirm = asking && (
    <Danger
      title={`Disconnect GitHub from ${workspace}?`}
      action="Disconnect"
      pending={disconnect.isPending}
      onConfirm={() => disconnect.mutate()}
      onCancel={() => setAsking(false)}
    >
      GitHub stops telling qbrix about pull requests and commits, so new mentions aren&rsquo;t recorded and no draft is
      suggested for launch. Mentions already in loops&rsquo; histories stay. {found.owner}&rsquo;s app stays on GitHub
      until you delete it there; qbrix links you to it next. Connecting again later creates a new app.
    </Danger>
  );

  switch (shape(found)) {
    case "connected":
      return (
        <>
          <div className="flex flex-col">
            <Connection found={found} admin={admin} onDisconnect={() => setAsking(true)} />
            {confirm ? <div className="mt-3">{confirm}</div> : <ReachLine found={found} admin={admin} />}
            <Repositories found={found} admin={admin} />
          </div>
          <HowItReaches />
          {!admin && <p className="n-meta text-n-text-3">Admins connect and disconnect GitHub.</p>}
        </>
      );
    case "half-installed":
      return (
        <div className="flex flex-col gap-3">
          <Notice
            tone="part"
            title={`${found.owner}'s app exists on GitHub but isn't installed yet.`}
            body="Finish installing it on GitHub, or disconnect to start over."
          />
          {confirm || (
            <div className="flex gap-2">
              <a href={found.install_url} className={buttonClass("primary")}>
                Finish installing ↗
              </a>
              <Button variant="secondary" onClick={() => setAsking(true)}>
                Disconnect
              </Button>
            </div>
          )}
        </div>
      );
    case "not-connected":
      return admin ? (
        <Connect found={found} workspace={workspace} onConnecting={onConnecting} />
      ) : (
        <div className="flex flex-col gap-1 rounded-n-panel bg-n-fill-1 px-3.5 py-3">
          <p className="n-body font-medium text-n-text-1">GitHub isn&rsquo;t connected</p>
          <p className="n-meta text-n-text-2">
            An admin connects it here. Until then, loops&rsquo; histories show only changes and notes.
          </p>
        </div>
      );
  }
}

function useDisconnect(found: GitHub, onGone: (gone: Gone) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: githubApi.disconnect,
    onSuccess: ({ app_settings_url }) => {
      onGone({ owner: found.owner ?? "the workspace", appSettingsUrl: app_settings_url });
      queryClient.invalidateQueries({ queryKey: queryKeys.github });
    },
    onError: () => queryClient.invalidateQueries({ queryKey: queryKeys.github }),
  });
}

function Connect({
  found,
  workspace,
  onConnecting,
}: {
  found: GitHub;
  workspace: string;
  onConnecting: () => void;
}) {
  const queryClient = useQueryClient();
  const { data } = useWorkspace();
  const [organisation, setOrganisation] = useState("");
  const [refused, setRefused] = useState<string | undefined>();
  const [leaving, setLeaving] = useState(false);
  const connect = useMutation({
    mutationFn: githubApi.connect,
    onSuccess: ({ form_action, manifest }) => {
      setLeaving(true);
      postManifest(form_action, manifest);
    },
    onError: () => queryClient.invalidateQueries({ queryKey: queryKeys.github }),
  });
  const where = reach(found);
  const busy = connect.isPending || leaving;

  return (
    <>
      {where.kind === "unreachable" && (
        <Notice
          tone="part"
          title={where.note}
          body="Linking pull requests needs an address GitHub can call. Everything else in qbrix works without it."
        />
      )}
      <WhatItReads />
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const refusal = organisationRefusal(organisation);
          setRefused(refusal);
          if (refusal) return;
          onConnecting();
          connect.mutate(organisation.trim() || undefined);
        }}
      >
        <TextField
          label="GitHub organisation"
          style={{ maxWidth: 280 }}
          placeholder={data?.slug}
          value={organisation}
          disabled={busy}
          hint="Optional. Empty puts the app on your own GitHub account."
          error={refused}
          onChange={(event) => {
            setOrganisation(event.target.value);
            setRefused(undefined);
          }}
        />
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy}>
            <Github size={14} />
            {busy ? "Opening GitHub…" : "Connect GitHub"}
          </Button>
          <span className="n-meta text-n-text-3">
            {where.kind === "unreachable"
              ? "Connecting works; events wait for a public address."
              : `GitHub opens to create ${workspace}'s own read-only app.`}
          </span>
        </div>
      </form>
    </>
  );
}

function Connection({ found, admin, onDisconnect }: { found: GitHub; admin: boolean; onDisconnect: () => void }) {
  const now = useMinute();
  return (
    <div className="flex items-center gap-3 rounded-n-panel border border-n-line px-3.5 py-3">
      <Github size={18} className="shrink-0 text-n-text-1" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="n-body font-medium text-n-text-1">Connected to {found.owner} on GitHub</p>
        <p className="n-meta whitespace-pre text-n-text-3">{setUpLine(found, now)}</p>
      </div>
      {admin && (
        <Button variant="secondary" onClick={onDisconnect}>
          Disconnect
        </Button>
      )}
    </div>
  );
}

function ReachLine({ found, admin }: { found: GitHub; admin: boolean }) {
  const where = reach(found);
  const queryClient = useQueryClient();
  const follow = useMutation({
    mutationFn: githubApi.follow,
    onSuccess: (read) => queryClient.setQueryData(queryKeys.github, read),
    onError: () => queryClient.invalidateQueries({ queryKey: queryKeys.github }),
  });
  if (where.kind === "moved") {
    return (
      <div className="mt-3 mb-4 flex flex-col gap-3">
        <Notice
          tone="part"
          title={where.note}
          body={
            admin
              ? "Pull requests won't reach loops until GitHub sends events here. Point it here to fix that."
              : "Pull requests won't reach loops until GitHub sends events here. An admin can point it here."
          }
        />
        {admin && (
          <div>
            <Button variant="secondary" disabled={follow.isPending} onClick={() => follow.mutate()}>
              {follow.isPending ? "Pointing GitHub here…" : "Point GitHub here"}
            </Button>
          </div>
        )}
      </div>
    );
  }
  if (where.kind === "unreachable") {
    return (
      <div className="mt-3 mb-4">
        <Notice
          tone="part"
          title={where.note}
          body="Pull requests won't reach loops until it does. Everything else in qbrix works without it."
        />
      </div>
    );
  }
  const reached = where.kind === "reached";
  return (
    <p className="flex items-center gap-1.5 pt-2.5 pb-4.5 n-meta text-n-text-2">
      {reached ? (
        <CircleCheck size={13} className="text-n-ok-fg" />
      ) : (
        <Loader size={13} className="text-n-text-3" />
      )}
      {reached ? "GitHub reaches this install." : "Waiting for GitHub's first event. This settles within a minute."}
    </p>
  );
}

function Repositories({ found, admin }: { found: GitHub; admin: boolean }) {
  const now = useMinute();
  const list = found.repositories;

  if (list && list.length === 0) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-n-panel border border-dashed border-n-line p-4">
        <p className="n-body font-medium text-n-text-1">The app may see no repositories yet</p>
        <p className="n-meta text-n-text-2">
          Choose them on GitHub, where {found.owner}&rsquo;s app is installed. Pull requests mention loops only from
          repositories it may see.
        </p>
        {admin && found.manage_url && <OutLink href={found.manage_url}>Choose on GitHub</OutLink>}
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <div className="flex items-center pb-1">
        <span className="flex-1 n-meta font-medium text-n-text-3">Repositories it may see</span>
        {admin && found.manage_url && <OutLink href={found.manage_url}>Change on GitHub</OutLink>}
      </div>
      {list === null ? (
        <p className="py-2 n-meta text-n-text-2">
          GitHub didn&rsquo;t answer just now, so the repositories aren&rsquo;t listed. Mentions still arrive.
        </p>
      ) : (
        list.map((repository) => (
          <div key={repository.full_name} className="flex gap-4 border-b border-n-line-2 py-2">
            <span title={repository.full_name} className="w-[200px] shrink-0 truncate n-mono n-body text-n-text-1">
              {repository.full_name}
            </span>
            <span className="n-meta whitespace-pre text-n-text-2">{mentionsLine(repository, now)}</span>
          </div>
        ))
      )}
    </div>
  );
}

function HowItReaches() {
  return (
    <div className="flex flex-col gap-1.5 rounded-n-panel bg-n-fill-1 px-3.5 py-2.5 n-meta text-n-text-2">
      <p className="font-medium text-n-text-1">How a pull request reaches a loop</p>
      <p>
        In a title or description: <code className="n-mono text-n-text-1">qbrix:checkout-headline</code> or the
        loop&rsquo;s link
      </p>
      <p>
        In a branch name: <code className="n-mono text-n-text-1">qbrix/checkout-headline</code>
      </p>
      <p>
        Agents are told to do this on every loop. When a pull request that mentions a draft merges, the draft&rsquo;s
        creator is asked in the inbox whether to launch it. qbrix never launches on its own.
      </p>
    </div>
  );
}

function WhatItReads() {
  return (
    <div className="grid grid-cols-2 gap-6 n-meta text-n-text-2">
      <div className="flex flex-col gap-1.5">
        <p className="flex items-center gap-1.5 font-medium text-n-text-3">
          <Eye size={13} />
          What it reads
        </p>
        <p>Pull requests: title, description, branch, author, state and times</p>
        <p>Commits on the default branch: message, author, time</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="flex items-center gap-1.5 font-medium text-n-text-3">
          <EyeOff size={13} />
          What it never does
        </p>
        <p>Read files or diffs</p>
        <p>Write to GitHub: no comments, statuses or pushes</p>
        <p>Launch a loop: a merge asks in the inbox</p>
      </div>
    </div>
  );
}

function OutLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="n-meta font-medium text-n-text-1 hover:underline">
      {children} ↗
    </a>
  );
}

const ICON: Record<Tone, LucideIcon> = {
  ok: CircleCheck,
  new: Hourglass,
  part: WifiOff,
  no: CloudOff,
};

function Notice({ tone, title, body }: NoticeText) {
  return (
    <SharedNotice tone={tone} icon={ICON[tone]} title={title}>
      {body}
    </SharedNotice>
  );
}
