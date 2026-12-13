"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isSameDay } from "date-fns";
import { cn } from "@qbrix/ui/lib/utils";
import { useToast } from "@qbrix/ui/components/toast";
import { Button } from "@qbrix/ui/components/button";
import { StagedPanel } from "@/components/loop/staged-action";
import { connections as connectionsApi } from "@/lib/api/connections";
import { inbox } from "@/lib/api/inbox";
import { queryKeys } from "@/lib/api/query-keys";
import type { Connection } from "@/lib/api/types";
import { connectionHealth, endsOn } from "@/lib/connection/health";
import { levelsSummary } from "@/lib/connection/level";
import { ago } from "@/lib/loop/fact";
import { settingsHref, type SettingsScope } from "./section";

export function since(at: string): string {
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function usedToday(connections: Connection[], now: number): number {
  return connections.filter((connection) => connection.last_used_at && isSameDay(Date.parse(connection.last_used_at), now))
    .length;
}

export function ConnectionRows({
  connections,
  scope,
  now,
  trailing,
  below,
}: {
  connections: Connection[];
  scope: SettingsScope;
  now: number;
  trailing?: (connection: Connection) => React.ReactNode;
  below?: (connection: Connection) => React.ReactNode;
}) {
  return (
    <div className="flex flex-col">
      <div className="flex gap-6 pb-2 n-label font-normal text-n-text-3">
        <span className="flex-1">Connection</span>
        <span className="w-[220px]">Levels</span>
        <span className="w-[140px]">Last used</span>
        {trailing && <span className="w-[72px]" />}
      </div>
      {connections.map((connection) => {
        const ending = connectionHealth(connection, now) === "ending";
        const levels = levelsSummary(connection.levels_changed);
        return (
          <div key={connection.id} className="flex flex-col border-t border-n-line-2">
            <div className="relative flex gap-6 py-3 hover:bg-n-fill-1">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Link
                  href={settingsHref(scope, "connections", connection.id)}
                  className="truncate n-body font-medium text-n-text-1 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-n-ink"
                >
                  {connection.client.name}
                </Link>
                <span className="n-meta text-n-text-3">
                  {connection.user.name} · since {since(connection.created_at)}
                </span>
              </div>
              <div className="flex w-[220px] min-w-0 flex-col gap-0.5">
                <span className="n-body text-n-text-1">{levels.value}</span>
                {levels.detail && <span className="truncate n-meta text-n-text-3">{levels.detail}</span>}
              </div>
              <div className="flex w-[140px] flex-col gap-0.5">
                <span className="flex items-center gap-1.5 n-body text-n-text-1">
                  <span className={cn("size-1.5 rounded-full", ending ? "bg-n-part-fg" : "bg-n-ok-fg")} />
                  {connection.last_used_at ? ago(connection.last_used_at, now) : "Not used yet"}
                </span>
                {ending && <span className="n-meta text-n-part-fg">Ends {endsOn(connection)}</span>}
              </div>
              {trailing && <div className="relative z-10 flex w-[72px] items-start justify-end">{trailing(connection)}</div>}
            </div>
            {below?.(connection)}
          </div>
        );
      })}
    </div>
  );
}

export function useRevoke() {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (connection: Connection) => connectionsApi.revoke(connection.id),
    onSuccess: (_, connection) => toast.success(`Revoked ${connection.client.name}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.connections.all }),
  });
}

/** only your own inbox is readable */
function useWaiting(connection: Connection, mine: boolean): number {
  const read = useQuery({ queryKey: queryKeys.inbox.all, queryFn: () => inbox.get(), enabled: mine });
  if (!mine || !read.data) return 0;
  return read.data.waiting.filter((item) => item.change?.via?.connection_id === connection.id).length;
}

export function RevokePanel({
  connection,
  mine,
  pending,
  onCancel,
  onRevoke,
}: {
  connection: Connection;
  mine: boolean;
  pending: boolean;
  onCancel: () => void;
  onRevoke: () => void;
}) {
  const waiting = useWaiting(connection, mine);
  const client = connection.client.name;
  const person = connection.user.name;
  const left = mine
    ? waiting > 0
      ? `, and its ${plural(waiting, "change")} waiting on you ${waiting === 1 ? "stays" : "stay"} in your inbox to approve or decline`
      : ""
    : `, and any change of its waiting on ${person} stays in ${person}'s inbox`;

  return (
    <StagedPanel
      title={`Revoking ends ${client}'s connection now.`}
      action={
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="quiet" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onRevoke} disabled={pending}>
            {pending ? "Revoking…" : `Revoke ${client}`}
          </Button>
        </div>
      }
    >
      Its next call is refused. To come back it signs in again, as a new connection that starts at the defaults. What
      it did stays in history as &ldquo;{person} via {client}&rdquo;{left}. Revoking isn&rsquo;t a change, so it
      can&rsquo;t be undone.
    </StagedPanel>
  );
}
