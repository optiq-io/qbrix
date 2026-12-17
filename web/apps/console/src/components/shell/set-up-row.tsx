"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useAuth } from "@/lib/auth/context";
import { setUp } from "@/lib/workspace/set-up";
import { useAnyLoop, useGitHub, useWebhook, useYourConnections } from "./data";

const RADIUS = 6.5;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** reads settle before the row shows, so a step is never claimed open while it is still being asked */
export function SetUpRow() {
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
      className="mb-1 flex flex-col gap-0.5 rounded-n-control hover:bg-n-fill-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-n-ink"
    >
      <span className="flex items-center gap-2 px-2 py-1">
        <Progress done={card.done} of={card.steps.length} />
        <span className="n-body text-n-text-1">Set up qbrix</span>
        <span className="n-label ml-auto font-normal tabular-nums text-n-text-3">
          {card.done} of {card.steps.length}
        </span>
      </span>
      <span className="flex items-center gap-1.5 pb-1 pl-[31px] pr-2 pt-0.5">
        <span className="n-meta text-n-text-2">{card.next.label}</span>
        <ArrowRight size={11} aria-hidden className="shrink-0 text-n-text-3" />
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

function Progress({ done, of }: { done: number; of: number }) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" aria-hidden className="shrink-0">
      <circle cx="8" cy="8" r={RADIUS} strokeWidth={1.75} className="stroke-n-text-1/15" />
      {done > 0 && (
        <circle
          cx="8"
          cy="8"
          r={RADIUS}
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeDasharray={`${(done / of) * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
          transform="rotate(-90 8 8)"
          className="stroke-n-text-1"
        />
      )}
    </svg>
  );
}
