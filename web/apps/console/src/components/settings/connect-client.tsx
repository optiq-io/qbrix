"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, LoaderCircle } from "lucide-react";
import { AgentPrompt } from "@qbrix/ui/components/empty";
import { useCopy } from "@qbrix/ui/components/copy";
import { Segmented } from "@qbrix/ui/components/segmented";
import { connections } from "@/lib/api/connections";
import { queryKeys } from "@/lib/api/query-keys";
import { useAuth } from "@/lib/auth/context";
import { yours } from "@/lib/connection/health";
import { arrivedConnection, clientLines, mcpUrl, type ClientId } from "@/lib/connection/mcp";
import { settingsHref } from "./section";
import { SettingsSlot } from "./settings-slot";
import { SettingsTitle } from "./settings-frame";

const POLL_MS = 3_000;

const FIRST_PROMPTS = [
  "What loops do we have, and does any need me?",
  "Start a loop for the checkout headline with three options",
  "Wire the onboarding loop into our signup code",
];

export const CONNECTED_PARAM = "connected";

function useArrival(): void {
  const { user } = useAuth();
  const router = useRouter();
  const before = useRef<Set<string> | null>(null);
  const { data } = useQuery({
    queryKey: queryKeys.connections.list,
    queryFn: connections.list,
    enabled: !!user,
    refetchInterval: POLL_MS,
    staleTime: 0,
  });

  useEffect(() => {
    if (!data || !user) return;
    const mine = yours(data, user.id);
    if (before.current === null) {
      before.current = new Set(mine.map((connection) => connection.id));
      return;
    }
    const arrived = arrivedConnection(before.current, mine);
    if (arrived) router.replace(`${settingsHref("you", "connections", arrived.id)}?${CONNECTED_PARAM}=1`);
  }, [data, user, router]);
}

export function ConnectClientPage() {
  const [client, setClient] = useState<ClientId>("claude-code");
  const [url, setUrl] = useState<string | null>(null);
  useArrival();
  useEffect(() => setUrl(mcpUrl()), []);

  const lines = useMemo(() => (url ? clientLines(url) : []), [url]);
  const current = lines.find((each) => each.id === client);

  return (
    <>
      <SettingsSlot name="crumb">Connect a client</SettingsSlot>
      <div className="flex flex-col gap-1.5">
        <span className="flex items-center gap-1.5 n-label font-normal text-n-text-3">
          <span aria-hidden className="size-1.5 rounded-full border border-n-text-3" />
          listening for a client
        </span>
        <SettingsTitle title="Connect your client">
          Add qbrix to your agent with one line. It sends you back here to sign in. From then on your agent works with loops in
          your name, at the levels you approve.
        </SettingsTitle>
      </div>

      <Step number={1} title="Add the server to your client">
        <Segmented
          label="Client"
          value={client}
          onChange={setClient}
          options={lines.map(({ id, label }) => ({ value: id, label }))}
        />
        {current && <Line line={current.line} next={current.next} />}
      </Step>

      <Step number={2} title="Sign in and approve">
        <p className="n-body text-n-text-2">
          Your client opens this console. You see what it will act as, the levels it starts with, and approve. Nothing is shared
          until you do.
        </p>
        <p role="status" className="flex items-center gap-2 rounded-n-panel bg-n-fill-1 px-3 py-3 n-meta text-n-text-2">
          <LoaderCircle size={14} className="shrink-0 animate-spin text-n-text-3" />
          Waiting for your client to sign in. When it does, this page opens its connection.
        </p>
        <p className="n-meta text-n-text-3">
          Connected this client before? Signing in again renews that connection and keeps the levels you set; it&rsquo;s in Your
          connections.
        </p>
      </Step>

      <Step number={3} title="Ask it something">
        <div className="flex flex-col gap-2">
          {FIRST_PROMPTS.map((prompt) => (
            <AgentPrompt key={prompt} prompt={prompt} />
          ))}
        </div>
      </Step>

      <p className="n-meta text-n-text-3">
        Your app&rsquo;s code doesn&rsquo;t connect here; it sends decisions and outcomes with a key from Settings · Keys.
      </p>
    </>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-n-line pt-5">
      <h2 className="flex items-center gap-2 text-[15px] font-medium leading-[1.3] text-n-text-1">
        <span className="flex size-[18px] items-center justify-center rounded-full border border-n-line n-label font-normal text-n-text-2">
          {number}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Line({ line, next }: { line: string; next: string }) {
  const [copied, copy] = useCopy();
  const Icon = copied ? Check : Copy;

  return (
    <>
      <div className="flex items-start gap-3 rounded-n-panel bg-n-fill-1 px-3 py-3">
        <pre className="n-label min-w-0 flex-1 overflow-x-auto font-n-mono font-normal whitespace-pre text-n-text-1">{line}</pre>
        <button
          type="button"
          onClick={() => copy(line)}
          className="flex h-6 shrink-0 items-center gap-1.5 rounded-n-control border border-n-line bg-n-surface px-2 n-meta font-medium text-n-text-1 hover:bg-n-fill-1"
        >
          <Icon size={12} className="text-n-text-3" />
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="n-meta text-n-text-3">{next}</p>
    </>
  );
}
