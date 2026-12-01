"use client";

import { useState } from "react";
import { Button } from "@qbrix/ui/next/button";
import { Header } from "@/components/next/header/header";
import { useConnections, useMinute, useWorkspace } from "@/components/next/shell/data";
import { useAuth } from "@/lib/auth/context";
import { connectionHealth } from "@/lib/connection/health";
import { ConnectionRows, plural, RevokePanel, useRevoke } from "./connection-rows";

export function WorkspaceConnections() {
  const { user } = useAuth();
  const { data: connections } = useConnections();
  const { data: workspace } = useWorkspace();
  const now = useMinute();
  const revoke = useRevoke();
  const [revoking, setRevoking] = useState<string | null>(null);

  const list = connections ?? [];
  const name = workspace ? workspace.name || workspace.slug : "the workspace";
  const people = new Set(list.map((connection) => connection.user.id)).size;

  if (!connections) return null;

  return (
    <>
      <Header
        name="Connections"
        pulse="idle"
        eyebrow={[[{ kind: "text", text: plural(list.length, "connection") }], [{ kind: "text", text: plural(people, "person", "people") }]]}
        facts={[
          { key: "connections", label: "Connections", value: String(list.length), caption: `in ${name}` },
          { key: "people", label: "People", value: String(people), caption: "with a connection" },
          {
            key: "ending",
            label: "Ending",
            value: String(list.filter((connection) => connectionHealth(connection, now) === "ending").length),
            caption: "within 30 days",
          },
        ]}
        shortcuts={false}
      />

      {list.length === 0 && <p className="n-body text-n-text-3">No client acts for anyone in {name} yet.</p>}

      {list.length > 0 && (
        <>
          <ConnectionRows
            connections={list}
            scope="workspace"
            now={now}
            trailing={(connection) =>
              revoking !== connection.id && (
                <Button variant="danger" size="sm" onClick={() => setRevoking(connection.id)}>
                  Revoke
                </Button>
              )
            }
            below={(connection) =>
              revoking === connection.id && (
                <div className="pb-3">
                  <RevokePanel
                    connection={connection}
                    mine={connection.user.id === user?.id}
                    pending={revoke.isPending}
                    onCancel={() => setRevoking(null)}
                    onRevoke={() => revoke.mutate(connection, { onSuccess: () => setRevoking(null) })}
                  />
                </div>
              )
            }
          />
          <p className="n-meta text-n-text-3">
            Every client acting for someone in {name}. You can open and revoke any of them; only its person changes its
            levels. Revoking isn&rsquo;t possible over MCP.
          </p>
        </>
      )}
    </>
  );
}
