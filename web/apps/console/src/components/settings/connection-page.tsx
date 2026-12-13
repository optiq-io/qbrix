"use client";

import { useEffect, useState } from "react";
import { notFound, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@qbrix/ui/components/toast";
import { Button } from "@qbrix/ui/components/button";
import { StagedBar } from "@qbrix/ui/components/staged-bar";
import { Header } from "@/components/header/header";
import { useConnections, useMinute } from "@/components/shell/data";
import { auth } from "@/lib/api/auth";
import { connections as connectionsApi } from "@/lib/api/connections";
import { queryKeys } from "@/lib/api/query-keys";
import type { AutonomyLevel, Connection, ConnectionLevel, User } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/context";
import { endsOn } from "@/lib/connection/health";
import { kindLabel, levelsSummary, offDefaults, stage, stageDefaults, stagedLine, type StagedLevels } from "@/lib/connection/level";
import { ago } from "@/lib/loop/fact";
import { RevokePanel, since, useRevoke } from "./connection-rows";
import { JustConnected } from "./just-connected";
import { DefaultDot, LevelsTable } from "./levels";
import { settingsHref, type SettingsScope } from "./section";
import { SettingsSlot } from "./settings-slot";

const MEMBERS = { limit: 100 };

function usePersonRole(connection: Connection | undefined, mine: boolean): User["role"] | undefined {
  const { user } = useAuth();
  const members = useQuery({
    queryKey: queryKeys.workspace.members(MEMBERS),
    queryFn: () => auth.listMembers(MEMBERS),
    enabled: Boolean(connection) && !mine,
  });
  if (mine) return user?.role;
  return members.data?.users.find((member) => member.id === connection?.user.id)?.role;
}

export function ConnectionPage({ scope, id }: { scope: SettingsScope; id: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const list = useConnections();
  const connection = list.data?.find((each) => each.id === id);
  const mine = connection?.user.id === user?.id;
  const revoke = useRevoke();
  const [revoking, setRevoking] = useState(false);

  if (list.isSuccess && !revoke.isSuccess && (!connection || (scope === "you" && !mine))) notFound();
  if (!connection || !user) return null;

  const onlyReads = mine && user.role === "viewer";
  const revokePanel = revoking && (
    <RevokePanel
      connection={connection}
      mine={mine}
      pending={revoke.isPending}
      onCancel={() => setRevoking(false)}
      onRevoke={() => revoke.mutate(connection, { onSuccess: () => router.push(settingsHref(scope, "connections")) })}
    />
  );

  return (
    <>
      <SettingsSlot name="crumb">{mine ? connection.client.name : `${connection.client.name} · ${connection.user.name}`}</SettingsSlot>
      {!revoking && (
        <SettingsSlot name="actions">
          <Button variant="danger" size="sm" onClick={() => setRevoking(true)}>
            Revoke
          </Button>
        </SettingsSlot>
      )}

      {onlyReads ? (
        <>
          <ConnectionHeader connection={connection} mine={mine} staged={{}} onlyReads />
          <JustConnected client={connection.client.name} hasLevels={false} />
          {revokePanel}
          <p className="n-meta text-n-text-3">A viewer&rsquo;s connection only reads, so it has no levels to set.</p>
        </>
      ) : (
        <LevelsSection connection={connection} mine={mine} revokePanel={revokePanel} />
      )}
    </>
  );
}

function ConnectionHeader({
  connection,
  mine,
  staged,
  onlyReads = false,
}: {
  connection: Connection;
  mine: boolean;
  staged: StagedLevels;
  onlyReads?: boolean;
}) {
  const now = useMinute();
  const role = usePersonRole(connection, mine);
  const levels = levelsSummary(connection.levels_changed);
  const stagedCount = Object.keys(staged).length;
  const article = role === "admin" ? "an" : "a";

  return (
    <Header
      name={connection.client.name}
      pulse="idle"
      eyebrow={[
        [{ kind: "text", text: "connected" }],
        [{ kind: "text", text: connection.last_used_at ? `last used ${ago(connection.last_used_at, now)}` : "not used yet" }],
      ]}
      facts={[
        {
          key: "acts-as",
          label: "Acts as",
          value: connection.user.name,
          caption: role ? `as ${article} ${role}, never more` : "never more than its person",
        },
        { key: "connected", label: "Connected", value: since(connection.created_at), caption: `from ${connection.client.name}` },
        { key: "ends", label: "Ends", value: endsOn(connection), caption: "90 days after its last use" },
        onlyReads
          ? { key: "levels", label: "Levels", value: "—", caption: "it only reads" }
          : {
              key: "levels",
              label: "Levels",
              value: levels.value,
              caption:
                stagedCount > 0
                  ? `${stagedCount} staged`
                  : connection.levels_changed.length > 0
                    ? connection.levels_changed.map((row) => kindLabel(row.kind)).join(", ")
                    : "for every kind",
            },
      ]}
      shortcuts={false}
    />
  );
}

function LevelsSection({
  connection,
  mine,
  revokePanel,
}: {
  connection: Connection;
  mine: boolean;
  revokePanel: React.ReactNode;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [staged, setStaged] = useState<StagedLevels>({});
  const read = useQuery({
    queryKey: queryKeys.connections.levels(connection.id),
    queryFn: () => connectionsApi.levels(connection.id),
  });

  useEffect(() => setStaged({}), [connection.id]);

  const apply = useMutation({
    mutationFn: (levels: Record<string, AutonomyLevel>) => connectionsApi.setLevels(connection.id, { levels }),
    onSuccess: ({ levels }) => {
      queryClient.setQueryData(queryKeys.connections.levels(connection.id), levels);
      setStaged({});
      toast.success("Applied");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.connections.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.changes.all });
    },
  });

  const rows: ConnectionLevel[] = read.data ?? [];
  const count = Object.keys(staged).length;
  const person = connection.user.name;
  const client = connection.client.name;

  return (
    <>
      {mine && (
        <SettingsSlot name="staged">
          <StagedBar
            count={count}
            line={stagedLine(client, rows, staged)}
            onDiscard={() => setStaged({})}
            onApply={() => apply.mutate(staged)}
            applying={apply.isPending}
          />
        </SettingsSlot>
      )}

      <ConnectionHeader connection={connection} mine={mine} staged={staged} />
      <JustConnected client={client} hasLevels />
      {revokePanel}

      {read.data && (
        <LevelsTable
          rows={rows}
          staged={staged}
          onStage={mine ? (kind, level) => setStaged((current) => stage(rows, current, kind, level)) : undefined}
          foot={
            mine ? (
              <>
                <DefaultDot />
                <span className="flex-1">
                  marks the default. Applying records one change, &ldquo;{person} changed the levels of {client}&rdquo;,
                  which can be undone.
                </span>
                {offDefaults(rows, staged) && (
                  <Button variant="secondary" size="sm" onClick={() => setStaged(stageDefaults(rows))}>
                    Return to defaults
                  </Button>
                )}
              </>
            ) : (
              <span>
                Only {person} changes these levels. As an admin you can read them and revoke the connection; revoking
                leaves its history as &ldquo;{person} via {client}&rdquo;.
              </span>
            )
          }
        />
      )}
    </>
  );
}
