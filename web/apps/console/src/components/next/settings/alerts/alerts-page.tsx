"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { useToast } from "@qbrix/ui/components/toast";
import { Button } from "@qbrix/ui/next/button";
import { useCopy } from "@qbrix/ui/next/copy";
import { TextField } from "@qbrix/ui/next/field";
import { Consequence } from "@qbrix/ui/next/staged";
import { StateDot } from "@qbrix/ui/next/state";
import { useMinute, useWebhook } from "@/components/next/shell/data";
import { queryKeys } from "@/lib/api/query-keys";
import { ApiError, type Webhook, type WebhookDelivery } from "@/lib/api/types";
import { useApiErrorToast } from "@/lib/api/use-api-error-toast";
import { webhook as webhookApi } from "@/lib/api/webhook";
import { useAuth } from "@/lib/auth/context";
import { carried, clock, host, result, status, testAnswer, type Result } from "@/lib/webhook/delivery";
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

export function AlertsPage() {
  const { user } = useAuth();
  const read = useWebhook({ poll: true });
  const [secret, setSecret] = useState<string | null>(null);
  const admin = user?.role === "admin";

  if (!read.data) return <Intro />;

  return (
    <>
      <Intro />
      {read.data.configured ? (
        <>
          {secret && <SecretOnce secret={secret} onDone={() => setSecret(null)} />}
          <StatusLine found={read.data} admin={admin} />
          <Setup found={read.data} admin={admin} onSecret={setSecret} />
          <Deliveries deliveries={read.data.deliveries} />
          {!admin && <p className="n-meta text-n-text-3">Ask an admin to change this.</p>}
        </>
      ) : admin ? (
        <AddWebhook onSecret={setSecret} />
      ) : (
        <p className="n-body text-n-text-2">
          No webhook yet, so alerts only reach the console. Ask an admin to add one.
        </p>
      )}
    </>
  );
}

function Intro() {
  return (
    <SettingsTitle title="Alerts">
      qbrix posts each alert, and its recovery, to one address for the workspace, signed. A Slack incoming webhook
      link works as it is.
    </SettingsTitle>
  );
}

function AddWebhook({ onSecret }: { onSecret: (secret: string) => void }) {
  const settle = useSettle();
  const showError = useApiErrorToast();
  const [url, setUrl] = useState("");
  const [refused, setRefused] = useState<string>();

  const add = useMutation({
    mutationFn: () => webhookApi.put(url.trim()),
    onSuccess: (found) => {
      if (found.secret) onSecret(found.secret);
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
    <form
      className="flex flex-col gap-3 rounded-n-panel border border-n-line p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (url.trim()) add.mutate();
      }}
    >
      <TextField
        label="Address"
        placeholder="https://hooks.slack.com/services/…"
        value={url}
        error={refused}
        hint="In Slack: add an incoming webhook to the channel, then paste its link here."
        disabled={add.isPending}
        onChange={(event) => {
          setUrl(event.target.value);
          setRefused(undefined);
        }}
      />
      <div>
        <Button type="submit" disabled={!url.trim() || add.isPending}>
          Add webhook
        </Button>
      </div>
    </form>
  );
}

function SecretOnce({ secret, onDone }: { secret: string; onDone: () => void }) {
  const [copied, copy] = useCopy();
  return (
    <div className="flex flex-col gap-3 rounded-n-panel border border-n-line bg-n-bg p-4">
      <div className="flex flex-col gap-1">
        <p className="n-body font-medium text-n-text-1">The signing secret</p>
        <p className="n-meta text-n-text-2">
          Copy it now: it won&rsquo;t be shown again. Whatever receives the alerts can check each message&rsquo;s
          signature with it.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <code className="n-mono n-body min-w-0 flex-1 break-all rounded-n-control bg-n-surface px-2.5 py-1.5 text-n-text-1">
          {secret}
        </code>
        <Button variant="secondary" onClick={() => copy(secret)}>
          {copied ? "Copied" : "Copy"}
        </Button>
        <Button variant="quiet" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

function ResultLabel({ result: { state, label } }: { result: Result }) {
  return (
    <span className="n-meta inline-flex items-center gap-1.5 text-n-text-2">
      {state ? <StateDot state={state} /> : <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-n-text-3" />}
      {label}
    </span>
  );
}

function StatusLine({ found, admin }: { found: Webhook; admin: boolean }) {
  const now = useMinute();
  const settle = useSettle();
  const [answer, setAnswer] = useState<WebhookDelivery | null>(null);
  const line = status(found, now);

  const test = useMutation({
    mutationFn: webhookApi.test,
    onSuccess: (delivery) => {
      setAnswer(delivery);
      settle();
    },
  });

  return (
    <div className="flex items-center gap-3">
      <StateDot state={line.state} />
      <p className={`n-body min-w-0 flex-1 ${line.state === "ok" ? "text-n-text-1" : line.state === "part" ? "text-n-part-fg" : "text-n-no-fg"}`}>
        {line.text}
        {line.detail && <span className="text-n-text-3"> · {line.detail}</span>}
      </p>
      {answer && !test.isPending && <ResultLabel result={testAnswer(answer)} />}
      <Button variant="secondary" size="sm" canEdit={admin} disabled={test.isPending} onClick={() => test.mutate()}>
        {test.isPending ? "Sending…" : "Send a test"}
      </Button>
    </div>
  );
}

type Asking = "change" | "regenerate" | "remove" | null;

function Setup({ found, admin, onSecret }: { found: Webhook; admin: boolean; onSecret: (secret: string) => void }) {
  const [revealed, setRevealed] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const reveal = useMutation({ mutationFn: webhookApi.reveal, onSuccess: setRevealed });

  const where = host(found.url_masked);
  const setUpOn = found.created_at ? format(found.created_at, "d MMM yyyy") : undefined;

  return (
    <>
      <section className="flex flex-col rounded-n-panel border border-n-line">
        <Row label="Address">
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
              <span className={`n-mono n-body min-w-0 flex-1 text-n-text-1 ${revealed ? "break-all" : "truncate"}`}>
                {revealed ?? found.url_masked}
              </span>
              <Button
                variant="quiet"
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
        <Row label="Set up by">
          <span className="n-body text-n-text-1">
            {found.created_by?.name ?? "—"}
            {setUpOn && <span className="text-n-text-3"> · {setUpOn}</span>}
          </span>
        </Row>
        {admin && (
          <Row label="Signing secret">
            <div className="flex items-center gap-2">
              <span className="n-mono n-body flex-1 text-n-text-1">whsec_…{found.secret_hint}</span>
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
          <Row label="">
            <div>
              <Button variant="danger" size="sm" disabled={asking === "remove"} onClick={() => setAsking("remove")}>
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
            onSecret(secret);
          }}
        />
      )}
      {asking === "remove" && <Remove where={where} onCancel={() => setAsking(null)} />}
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[140px_minmax(0,1fr)] items-start gap-4 border-b border-n-line-2 px-4 py-3 last:border-b-0">
      <span className="n-meta pt-0.5 font-medium text-n-text-3">{label}</span>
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
        label="Address"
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
        <Button variant="quiet" size="sm" onClick={onCancel}>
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
      title="Regenerating replaces the secret at once."
      action={
        <div className="flex gap-2">
          <Button variant="quiet" onClick={onCancel}>
            Cancel
          </Button>
          <Button disabled={regenerate.isPending} onClick={() => regenerate.mutate()}>
            Regenerate
          </Button>
        </div>
      }
    >
      The next message is signed with the new one, and the old one stops matching. Whatever checks signatures needs the
      new secret.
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
      title={`Removing stops alerts reaching ${where}.`}
      action={
        <div className="flex gap-2">
          <Button variant="quiet" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
            Remove
          </Button>
        </div>
      }
    >
      Alerts stay in the inbox. The deliveries below are cleared, and a new webhook gets a new secret.
    </Consequence>
  );
}

function Deliveries({ deliveries }: { deliveries: WebhookDelivery[] }) {
  const now = useMinute();
  return (
    <section className="flex flex-col gap-2">
      <h2 className="n-body font-semibold text-n-text-1">Last 5 deliveries</h2>
      {deliveries.length === 0 ? (
        <p className="n-meta text-n-text-3">Nothing sent yet. Send a test to check the address.</p>
      ) : (
        <ul className="flex flex-col">
          {deliveries.map((delivery) => (
            <li
              key={delivery.id}
              className="grid grid-cols-[96px_minmax(0,1fr)_auto] items-baseline gap-4 border-b border-n-line-2 py-2.5 last:border-b-0"
            >
              <span className="n-meta text-n-text-3">{clock(delivery.created_at, now)}</span>
              <span className="n-body min-w-0 truncate text-n-text-1" title={delivery.summary}>
                {carried(delivery)}
              </span>
              <ResultLabel result={result(delivery, now)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
