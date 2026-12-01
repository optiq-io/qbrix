"use client";

import { Check, Copy } from "lucide-react";
import { useCopy } from "./copy";
import { RailSection } from "./object-page";

export type WireProps = {
  loopKey: string;
  metricName: string;
  /** a link to the docs page for the reader's SDK */
  docs?: React.ReactNode;
  className?: string;
};

export type WireCalls = { select: string; outcome: string; track: string };

const OUTCOME = "outcome(request_id, 1)";

function trackCall(metricName: string): string {
  return `track(${JSON.stringify(metricName)}, 1)`;
}

export function wireCalls({ loopKey, metricName }: { loopKey: string; metricName: string }): WireCalls {
  return { select: `select(${JSON.stringify(loopKey)}, ctx)`, outcome: OUTCOME, track: trackCall(metricName) };
}

function Call({ call }: { call: string }) {
  const [copied, copy] = useCopy();
  const Icon = copied ? Check : Copy;

  return (
    <button
      type="button"
      onClick={() => copy(call)}
      aria-label={copied ? "Copied" : `Copy ${call}`}
      className="group flex w-full items-start gap-1 rounded-n-chip text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-n-ink"
    >
      <code className="n-label min-w-0 flex-1 font-n-mono font-normal tracking-normal wrap-anywhere text-n-text-2 group-hover:text-n-text-1">
        {call}
      </code>
      <Icon size={12} className="mt-px shrink-0 text-n-text-3 group-hover:text-n-text-1" />
    </button>
  );
}

function StepNumber({ n }: { n: number }) {
  return (
    <span
      aria-hidden
      className="flex size-3.5 shrink-0 items-center justify-center rounded-full bg-n-fill-2 text-[9px] leading-none text-n-text-2"
    >
      {n}
    </span>
  );
}

function Answers({ metricName }: { metricName: string }) {
  const ways = [
    { where: "In the code that called select", call: OUTCOME },
    { where: "Somewhere else", hint: "token or unit from a server", call: trackCall(metricName) },
  ];
  return (
    <div className="flex flex-col divide-y divide-n-line rounded-n-panel border border-n-line">
      {ways.map((way) => (
        <div key={way.where} className="flex flex-col gap-0.5 px-2.5 py-1.5">
          <p className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="n-meta text-n-text-1">{way.where}</span>
            {way.hint && <span className="n-label font-normal text-n-text-3">{way.hint}</span>}
          </p>
          <Call call={way.call} />
        </div>
      ))}
    </div>
  );
}

const QUESTION = "Where does the result happen?";

export function SendIt({ eventName, className }: { eventName: string; className?: string }) {
  return (
    <RailSection title="Send it" className={className}>
      <p className="n-meta text-n-text-1">{QUESTION}</p>
      <Answers metricName={eventName} />
    </RailSection>
  );
}

export function Wire({ loopKey, metricName, docs, className }: WireProps) {
  return (
    <RailSection title="Wire it" className={className}>
      <div className="flex items-center gap-2 rounded-n-panel bg-n-fill-1 px-2.5 py-1.5">
        <StepNumber n={1} />
        <Call call={wireCalls({ loopKey, metricName }).select} />
      </div>
      <div className="flex items-center gap-1.5">
        <StepNumber n={2} />
        <p className="n-meta text-n-text-1">{QUESTION}</p>
      </div>
      <Answers metricName={metricName} />
      {docs}
    </RailSection>
  );
}
