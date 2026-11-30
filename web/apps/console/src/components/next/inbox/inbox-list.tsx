"use client";

import Link from "next/link";
import { ArrowRight, BellOff } from "lucide-react";
import type { InboxRow, InboxSection, InboxSections } from "@/lib/inbox/item";
import { settingsHref } from "../settings/section";

const TITLES: Record<InboxSection, string> = {
  waiting: "Needs your decision",
  alerts: "Alerts",
  notified: "For your information",
};

const ORDER: InboxSection[] = ["waiting", "alerts", "notified"];

export function InboxList({
  sections,
  viewer,
  renderRow,
}: {
  sections: InboxSections;
  viewer: boolean;
  renderRow: (row: InboxRow) => React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      {ORDER.map((section) => {
        const rows = sections[section];
        const always = section === "waiting" && !viewer;
        if (rows.length === 0 && !always) return null;
        return (
          <section key={section} aria-label={TITLES[section]} className="flex flex-col gap-1">
            <h2 className="flex items-center gap-2 px-3 pt-1">
              <span className="n-meta font-semibold text-n-text-1">{TITLES[section]}</span>
              <span className="n-label font-normal tabular-nums text-n-text-3">{rows.length}</span>
            </h2>
            {rows.length === 0 ? (
              <p className="n-body px-3 py-1 text-n-text-3">Nothing is waiting on you.</p>
            ) : (
              <ul className="flex flex-col gap-0.5">{rows.map(renderRow)}</ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function WebhookHint({ admin }: { admin: boolean }) {
  return (
    <div className="flex gap-2 rounded-n-panel bg-n-fill-1 p-3">
      <BellOff size={14} className="mt-0.5 shrink-0 text-n-text-3" />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="n-meta font-medium leading-[1.45] text-n-text-1">Alerts only reach you in the console.</p>
        <p className="n-meta leading-[1.45] text-n-text-3">
          {admin ? "Send them to Slack from " : "An admin can send them to Slack from "}
          <Link
            href={settingsHref("workspace", "alerts")}
            className="inline-flex items-center gap-1 font-medium text-n-text-1 hover:underline"
          >
            Settings · Alerts
            <ArrowRight size={12} />
          </Link>
        </p>
      </div>
    </div>
  );
}
