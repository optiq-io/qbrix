"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonClass } from "@qbrix/ui/components/button";
import { Empty } from "@qbrix/ui/components/empty";
import { connectClientHref } from "@/components/settings/section";
import { routes } from "@/config/routes";
import { claudeCodeLine, mcpUrl } from "@/lib/connection/mcp";
import { START_LOOP } from "@/lib/loop/new-loop";

export function NewLoopLink() {
  return (
    <Link href={routes.newLoop} className={buttonClass("primary", "sm")}>
      <Plus size={13} />
      New loop
    </Link>
  );
}

export function NoLoops({ canEdit }: { canEdit: boolean }) {
  return (
    <Empty
      agent={{
        title: "Let your agent draft it",
        line: "It finds the place in your code and drafts the loop. Nothing changes for your users until it launches.",
        prompt: START_LOOP,
        connect: {
          command: claudeCodeLine(mcpUrl()),
          signIn: "Then run /mcp in Claude Code and choose qbrix to sign in.",
          href: connectClientHref,
        },
      }}
      hand={{
        title: "Make a loop yourself",
        line: "Name it, list its options and choose the metric it learns from. It starts as a draft, so nothing changes for your users until you launch it.",
        children: canEdit ? (
          <div>
            <NewLoopLink />
          </div>
        ) : null,
      }}
    />
  );
}
