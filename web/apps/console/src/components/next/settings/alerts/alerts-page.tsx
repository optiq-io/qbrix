"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, isSameYear } from "date-fns";
import { BellOff, CircleCheck, CircleX, Copy, Send } from "lucide-react";
import { useToast } from "@qbrix/ui/components/toast";
import { Button } from "@qbrix/ui/next/button";
import { useCopy } from "@qbrix/ui/next/copy";
import { TextField } from "@qbrix/ui/next/field";
import { Consequence } from "@qbrix/ui/next/staged";
import { StateDot } from "@qbrix/ui/next/state";
import { useMinute, useWebhook, useWorkspace } from "@/components/next/shell/data";
import { queryKeys } from "@/lib/api/query-keys";
import { ApiError, type Webhook, type WebhookDelivery } from "@/lib/api/types";
import { useApiErrorToast } from "@/lib/api/use-api-error-toast";
import { webhook as webhookApi } from "@/lib/api/webhook";
import { useAuth } from "@/lib/auth/context";
import {
  beneath,
  carried,
  destination,
  host,
  result,
  status,
  testAnswer,
  when,
  type TestAnswer,
} from "@/lib/webhook/delivery";
import { SettingsTitle } from "../settings-frame";

/** the read as the cache may keep it: never the whole address, never the secret */
function cacheable(found: Webhook): Webhook {
  const { url: _url, secret: _secret, ...rest } = found;
  return rest;
}

function useSettle() {
  const queryClient = useQueryClient();
  return (found?: Webhook) => {
    if (found) queryClient.setQueryData(queryKeys.webhook, cacheable(found));
    queryClient.invalidateQueries({ queryKey: queryKeys.webhook });
    queryClient.invalidateQueries({ queryKey: queryKeys.inbox.all });
  };
}

function urlRefusal(error: unknown): string | undefined {
  return error instanceof ApiError && error.code === "INVALID_WEBHOOK_URL" ? error.detail : undefined;
}

type Shown = { secret: string; title: string };

export function AlertsPage() {
  const { user } = useAuth();
  const read = useWebhook({ poll: true });
  const [shown, setShown] = useState<Shown | null>(null);
  const admin = user?.role === "admin";

  if (!read.data) return <Intro />;

  return (
    <>
      <Intro />
      {read.data.configured ? (
        <div className="flex flex-col">
          {shown && <SecretOnce shown={shown} />}
          <Setup found={read.data} admin={admin} onSecret={setShown} />
          <Deliveries deliveries={read.data.deliveries} />
        </div>
      ) : admin ? (
        <AddWebhook onSecret={setShown} />
      ) : (
        <NoWebhook />
      )}
    </>
  );
}

function Intro() {
  return (
    <SettingsTitle title="Alerts">
      qbrix tells you when a loop needs a person: when it pauses a loop whose decisions are failing, and when a loop
      stops receiving calls or outcomes, or can&rsquo;t learn from them. It tells you again when the loop is healthy.
      Every alert is in the inbox; the webhook also sends it where your team reads.
    </SettingsTitle>
  );
}

function Caption({ children }: { children: React.ReactNode }) {
  return <p className="pt-2 pb-6 text-[11px] leading-[1.45] text-n-text-3">{children}</p>;
}

function NoWebhook() {
  const workspace = useWorkspace();
  const name = workspace.data?.name;
  return (
    <div className="flex gap-2 rounded-n-panel bg-n-fill-1 p-3">
      <BellOff size={14} className="mt-0.5 shrink-0 text-n-text-3" />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="n-meta font-medium leading-[1.45] text-n-text-1">
          No webhook yet. Alerts only reach you in the console.
        </p>
        <p className="n-meta leading-[1.45] text-n-text-3">
          {name ? `An admin of ${name} can add one here.` : "An admin can add one here."}
        </p>
      </div>
    </div>
  );
}

function AddWebhook({ onSecret }: { onSecret: (shown: Shown) => void }) {
  const settle = useSettle();
  const showError = useApiErrorToast();
  const [url, setUrl] = useState("");
  const [refused, setRefused] = useState<string>();

  const add = useMutation({
    mutationFn: () => webhookApi.put(url.trim()),
    onSuccess: (found) => {
      if (found.secret) {
        onSecret({
          secret: found.secret,
          title: "The webhook is set up. Copy its signing secret now; it won't be shown again.",
        });
      }
      settle(found);
    },
    // replaces the global toast: a refused address is said under its field
    onError: (error) => {
      const refusal = urlRefusal(error);
      if (refusal) setRefused(refusal);
      else showError(error);
    },
  });

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-col gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (url.trim()) add.mutate();
        }}
      >
        <div className="flex items-start gap-2">
          <TextField
            label="Webhook URL"
            className="flex-1"
            placeholder="https://hooks.slack.com/services/…"
            value={url}
            error={refused}
            hint={
              refused
                ? undefined
                : "Each alert is posted as JSON with a text line, and signed. A Slack incoming webhook works as it is; so does any tool that accepts one."
            }
            disabled={add.isPending}
            onChange={(event) => {
              setUrl(event.target.value);
              setRefused(undefined);
            }}
          />
          <Button type="submit" className="mt-[22px]" disabled={!url.trim() || add.isPending}>
            Add webhook
          </Button>
        </div>
      </form>
      {!refused && (
        <div className="flex flex-col gap-1.5 rounded-n-panel bg-n-fill-1 px-3.5 py-3">
          <p className="n-meta font-medium text-n-text-1">For Slack</p>
          <ol className="n-meta flex flex-col gap-1.5 text-n-text-2">
            <li>1&nbsp;&nbsp;Pick the channel your team reads, and add an incoming webhook to it.</li>
            <li>2&nbsp;&nbsp;Copy the URL Slack gives you, and paste it above.</li>
            <li>3&nbsp;&nbsp;Send a test from here.</li>
          </ol>
        </div>
      )}
    </div>
  );
}

function SecretOnce({ shown }: { shown: Shown }) {
  const [copied, copy] = useCopy();
  return (
    <div className="mb-4 flex flex-col gap-2 rounded-n-panel border border-n-new-fg bg-n-new-bg px-3.5 py-3">
      <p className="n-body font-medium text-n-new-fg">{shown.title}</p>
      <div className="flex items-center gap-2 rounded-n-control bg-n-surface px-2.5 py-2">
        <code className="n-mono n-meta min-w-0 flex-1 break-all text-n-text-1">{shown.secret}</code>
        <Button variant="secondary" size="sm" onClick={() => copy(shown.secret)}>
          <Copy size={12} />
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <p className="n-meta text-n-text-2">
        Slack doesn&rsquo;t need it. Give it to a receiver you built, so it can check each message came from this
        install.
      </p>
    </div>
  );
}

function StatusLine({ found, admin }: { found: Webhook; admin: boolean }) {
  const now = useMinute();
  const settle = useSettle();
  const [answer, setAnswer] = useState<TestAnswer | null>(null);
  const line = status(found, now);

  const test = useMutation({
    mutationFn: webhookApi.test,
    onSuccess: (delivery: WebhookDelivery) => {
      setAnswer(testAnswer(delivery, found.url_masked));
      settle();
    },
  });

  const shown = test.isPending ? null : answer;

  return (
    <div className="flex flex-col gap-1.5 pb-4">
      <div className="flex min-h-8 items-center gap-3">
        {shown ? (
          <p
            className={`n-body flex min-w-0 flex-1 items-center gap-2 font-medium ${shown.delivered ? "text-n-ok-fg" : "text-n-no-fg"}`}
          >
            {shown.delivered ? <CircleCheck size={14} className="shrink-0" /> : <CircleX size={14} className="shrink-0" />}
            {shown.text}
          </p>
        ) : (
          <p className="n-body flex min-w-0 flex-1 items-center gap-2">
            {line.state ? (
              <StateDot state={line.state} />
            ) : (
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-n-text-3" />
            )}
            <span className="font-medium text-n-text-1">{line.text}</span>
            <span className="min-w-0 truncate text-n-text-3">· {line.detail}</span>
          </p>
        )}
        <Button variant="secondary" canEdit={admin} disabled={test.isPending} onClick={() => test.mutate()}>
          <Send size={14} />
          {test.isPending ? "Sending…" : "Send a test"}
        </Button>
      </div>
      {shown?.note && <p className="n-meta text-n-text-2">{shown.note}</p>}
    </div>
  );
}

type Asking = "change" | "regenerate" | "remove" | null;

function Setup({ found, admin, onSecret }: { found: Webhook; admin: boolean; onSecret: (shown: Shown) => void }) {
  const [revealed, setRevealed] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const reveal = useMutation({ mutationFn: webhookApi.reveal, onSuccess: setRevealed });

  const createdAt = found.created_at;
  const on = createdAt ? format(createdAt, isSameYear(createdAt, Date.now()) ? "d MMM" : "d MMM yyyy") : undefined;
  const by = found.created_by?.name;
  const setUp = [by && `by ${by}`, on && `on ${on}`].filter(Boolean).join(" ");

  return (
    <>
      <StatusLine found={found} admin={admin} />
      <section className="flex flex-col rounded-n-panel border border-n-line">
        <Row label="URL">
          {asking === "change" ? (
            <ChangeAddress
              current={revealed}
              onCancel={() => setAsking(null)}
              onDone={(url) => {
                setRevealed(url);
                setAsking(null);
              }}
            />
          ) : (
            <div className="flex items-center gap-2">
              <span className={`n-mono n-meta min-w-0 flex-1 text-n-text-1 ${revealed ? "break-all" : "truncate"}`}>
                {revealed ?? found.url_masked}
              </span>
              <Button
                variant="secondary"
                size="sm"
                canEdit={admin}
                disabled={reveal.isPending}
                onClick={() => (revealed ? setRevealed(null) : reveal.mutate())}
              >
                {revealed ? "Hide" : "Show"}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                canEdit={admin}
                onClick={() => {
                  if (!revealed) reveal.mutate();
                  setAsking("change");
                }}
              >
                Change
              </Button>
            </div>
          )}
        </Row>
        <Row label="Set up">
          <span className="n-meta text-n-text-2">{setUp || "—"}</span>
        </Row>
        {admin && (
          <Row label="Signing secret">
            <div className="flex items-center gap-2">
              <span className="n-mono n-meta flex-1 text-n-text-1">whsec_…{found.secret_hint}</span>
              <Button
                variant="secondary"
                size="sm"
                disabled={asking === "regenerate"}
                onClick={() => setAsking("regenerate")}
              >
                Regenerate
              </Button>
            </div>
          </Row>
        )}
        {admin && (
          <Row label="Remove">
            <div className="flex items-center gap-2">
              <span className="n-meta flex-1 text-n-text-2">
                Alerts stop going to {destination(found.url_masked)}; they stay in the inbox.
              </span>
              <Button
                variant="secondary"
                size="sm"
                className="text-n-no-fg"
                disabled={asking === "remove"}
                onClick={() => setAsking("remove")}
              >
                Remove webhook
              </Button>
            </div>
          </Row>
        )}
      </section>
      {asking === "regenerate" && (
        <Regenerate
          onCancel={() => setAsking(null)}
          onSecret={(secret) => {
            setAsking(null);
            onSecret({
              secret,
              title: "New signing secret. Copy it now; it won't be shown again. The old one no longer signs anything.",
            });
          }}
        />
      )}
      {asking === "remove" && <Remove where={host(found.url_masked)} onCancel={() => setAsking(null)} />}
      <Caption>
        {admin
          ? "Each alert is posted as JSON with a text line, and signed with the secret. Slack needs neither; a receiver you built checks the qbrix-signature header."
          : "Admins change the webhook."}
      </Caption>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-11 grid-cols-[120px_minmax(0,1fr)] items-center gap-3 border-b border-n-line-2 px-3.5 py-2.5 last:border-b-0">
      <span className="n-meta self-start pt-0.5 text-n-text-3">{label}</span>
      {children}
    </div>
  );
}

function ChangeAddress({
  current,
  onCancel,
  onDone,
}: {
  current: string | null;
  onCancel: () => void;
  onDone: (url: string) => void;
}) {
  const settle = useSettle();
  const showError = useApiErrorToast();
  const [url, setUrl] = useState(current ?? "");
  const [refused, setRefused] = useState<string>();

  useEffect(() => {
    if (current) setUrl((typed) => typed || current);
  }, [current]);

  const save = useMutation({
    mutationFn: () => webhookApi.put(url.trim()),
    onSuccess: (found) => {
      settle(found);
      onDone(url.trim());
    },
    onError: (error) => {
      const refusal = urlRefusal(error);
      if (refusal) setRefused(refusal);
      else showError(error);
    },
  });

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (url.trim()) save.mutate();
      }}
    >
      <TextField
        label="Webhook URL"
        hideLabel
        value={url}
        error={refused}
        hint="The signing secret stays the same."
        disabled={save.isPending}
        onChange={(event) => {
          setUrl(event.target.value);
          setRefused(undefined);
        }}
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!url.trim() || save.isPending}>
          Save
        </Button>
        <Button variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Regenerate({ onCancel, onSecret }: { onCancel: () => void; onSecret: (secret: string) => void }) {
  const settle = useSettle();
  const regenerate = useMutation({
    mutationFn: webhookApi.regenerate,
    onSuccess: (found) => {
      if (found.secret) onSecret(found.secret);
      settle(found);
    },
  });

  return (
    <Consequence
      className="mt-4"
      title="Regenerate the signing secret?"
      action={
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Keep this secret
          </Button>
          <Button
            variant="secondary"
            className="text-n-no-fg"
            disabled={regenerate.isPending}
            onClick={() => regenerate.mutate()}
          >
            Regenerate
          </Button>
        </div>
      }
    >
      Messages from now on are signed with the new one, and a receiver that checks signatures rejects them until it
      has it. Slack doesn&rsquo;t check. An alert still being retried is signed with the new one on its next try.
    </Consequence>
  );
}

function Remove({ where, onCancel }: { where: string; onCancel: () => void }) {
  const settle = useSettle();
  const queryClient = useQueryClient();
  const toast = useToast();
  const remove = useMutation({
    mutationFn: webhookApi.remove,
    onSuccess: () => {
      queryClient.setQueryData<Webhook>(queryKeys.webhook, { configured: false, deliveries: [] });
      toast.success("Removed the webhook");
      settle();
    },
  });

  return (
    <Consequence
      className="mt-4"
      title="Remove the webhook?"
      action={
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Keep webhook
          </Button>
          <Button
            variant="secondary"
            className="text-n-no-fg"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            Remove webhook
          </Button>
        </div>
      }
    >
      Alerts stop reaching {where}. They stay in the inbox, and the console says again that alerts only reach you
      there. Alerts not yet sent are dropped, and the last 5 deliveries are cleared.
    </Consequence>
  );
}

function Deliveries({ deliveries }: { deliveries: WebhookDelivery[] }) {
  const now = useMinute();
  return (
    <section className="flex flex-col gap-1">
      <h2 className="n-meta font-medium text-n-text-3">Last 5 deliveries</h2>
      {deliveries.length === 0 ? (
        <p className="n-body pt-1 text-n-text-2">None yet. Send a test, and it shows here.</p>
      ) : (
        <ul className="flex flex-col">
          {deliveries.map((delivery) => {
            const under = beneath(delivery);
            const { state, label } = result(delivery, now);
            return (
              <li
                key={delivery.id}
                className="grid grid-cols-[136px_minmax(0,1fr)_224px] items-start gap-4 border-b border-n-line-2 py-[9px]"
              >
                <span className="n-meta pt-px text-n-text-3">{when(delivery.created_at, now)}</span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="n-body text-n-text-1">{carried(delivery)}</span>
                  {under && <span className="n-meta text-n-text-3">{under}</span>}
                </span>
                <span
                  className={`n-meta inline-flex items-center gap-1.5 pt-[5px] ${state === "no" ? "text-n-no-fg" : "text-n-text-1"}`}
                >
                  {state ? (
                    <StateDot state={state} />
                  ) : (
                    <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-n-text-3" />
                  )}
                  {label}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
