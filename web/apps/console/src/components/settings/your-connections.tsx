"use client";

import Link from "next/link";
import { buttonClass } from "@qbrix/ui/components/button";
import { Header } from "@/components/header/header";
import { useMinute, useYourConnections } from "@/components/shell/data";
import { connectionHealth } from "@/lib/connection/health";
import { ConnectionRows, plural, usedToday } from "./connection-rows";
import { connectClientHref } from "./section";
import { SettingsSlot } from "./settings-slot";

export function YourConnections() {
  const { data: connections } = useYourConnections();
  const now = useMinute();
  const list = connections ?? [];

  if (!connections) return null;

  return (
    <>
      <SettingsSlot name="actions">
        <Link href={connectClientHref} className={buttonClass("secondary", "sm")}>
          Connect a client
        </Link>
      </SettingsSlot>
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

      {list.length === 0 && (
        <p className="n-body text-n-text-3">
          No client acts for you yet.{" "}
          <Link href={connectClientHref} className="text-n-text-2 underline hover:text-n-text-1">
            Connect one
          </Link>
          .
        </p>
      )}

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
