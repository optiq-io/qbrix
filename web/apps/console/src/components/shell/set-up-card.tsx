"use client";

import Link from "next/link";
import { cn } from "@qbrix/ui/lib/utils";
import { useAuth } from "@/lib/auth/context";
import { setUp } from "@/lib/workspace/set-up";
import { useAnyLoop, useGitHub, useWebhook, useYourConnections } from "./data";

/** reads settle before the card shows, so a step is never claimed open while it is still being asked */
export function SetUpCard() {
  const { user } = useAuth();
  const connections = useYourConnections();
  const webhook = useWebhook();
  const github = useGitHub();
  const loops = useAnyLoop();

  if (!connections.data || !webhook.data || !github.data || loops.data === undefined) return null;
  const card = setUp({
    connected: connections.data.length > 0,
    webhook: webhook.data.configured,
    github: github.data.connected,
    loops: loops.data,
    admin: user?.role === "admin",
  });
  if (!card) return null;

  return (
    <Link
      href={card.next.href}
      className="relative isolate mx-0.5 mb-2 flex min-h-[236px] flex-col justify-end gap-4 overflow-hidden rounded-xl border border-n-text-1/10 bg-linear-160 from-n-dawn-from via-n-dawn-via via-55% to-n-dawn-to p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-n-ink"
    >
      <span aria-hidden className="absolute -top-10 left-24 -z-10 size-[150px] rounded-full bg-n-dawn-glow-1 opacity-75 blur-[40px]" />
      <span aria-hidden className="absolute -left-8 top-[150px] -z-10 h-[120px] w-[140px] rounded-full bg-n-dawn-glow-2 opacity-60 blur-[44px]" />
      <span aria-hidden className="absolute -top-8 left-[122px] -z-10 size-[100px] rounded-full border-[10px] border-n-dawn-mark opacity-90" />
      <span aria-hidden className="absolute left-[212px] top-4 -z-10 h-[130px] w-2.5 bg-n-dawn-mark opacity-90" />
      <span className="flex flex-col gap-1.5">
        <span className="text-[17px] font-semibold leading-[1.45] text-n-text-1">Set up qbrix</span>
        <span className="n-meta text-n-text-2">{card.next.line}</span>
      </span>
      <span className="flex flex-col gap-1.5">
        <span aria-hidden className="flex gap-1">
          {card.steps.map((step) => (
            <span key={step.key} className={cn("h-[3px] flex-1 rounded-[2px]", step.done ? "bg-n-ink" : "bg-n-ink/15")} />
          ))}
        </span>
        <span className="font-n-mono text-[11px] leading-[1.45] text-n-text-3">
          {card.done} of {card.steps.length} done
        </span>
      </span>
      <ol className="sr-only">
        {card.steps.map((step) => (
          <li key={step.key}>
            {step.label}
            {step.optional ? ", optional" : ""}: {step.done ? "done" : "not done"}
          </li>
        ))}
      </ol>
    </Link>
  );
}
