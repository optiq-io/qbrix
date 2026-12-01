"use client";

import { Header } from "@/components/next/header/header";
import { useMinute, useYourConnections } from "@/components/next/shell/data";
import { connectionHealth } from "@/lib/connection/health";
import { ConnectionRows, plural, usedToday } from "./connection-rows";

export function YourConnections() {
  const { data: connections } = useYourConnections();
  const now = useMinute();
  const list = connections ?? [];

  if (!connections) return null;

  return (
    <>
      <Header
        name="Your connections"
        pulse="idle"
        eyebrow={[
          [{ kind: "text", text: plural(list.length, "connection") }],
          [{ kind: "text", text: `${usedToday(list, now)} used today` }],
        ]}
        facts={[
          { key: "connections", label: "Connections", value: String(list.length), caption: "acting for you" },
          {
            key: "ending",
            label: "Ending",
            value: String(list.filter((connection) => connectionHealth(connection, now) === "ending").length),
            caption: "within 30 days",
          },
          {
            key: "changed",
            label: "Off the defaults",
            value: String(list.filter((connection) => connection.levels_changed.length > 0).length),
            caption: "connections",
          },
        ]}
        shortcuts={false}
      />

      {list.length === 0 && <p className="n-body text-n-text-3">No client acts for you yet.</p>}

      {list.length > 0 && (
        <>
          <ConnectionRows connections={list} scope="you" now={now} />
          <p className="n-meta text-n-text-3">
            A connection acts as you, never more. Open one to set its levels or revoke it; neither can be done over MCP.
          </p>
        </>
      )}
    </>
  );
}
