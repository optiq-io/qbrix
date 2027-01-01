"use client";

import { useEffect, useState } from "react";
import { notFound, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Check, Info } from "lucide-react";
import { cn } from "@qbrix/ui/lib/utils";
import { Button } from "@qbrix/ui/components/button";
import { Change } from "@qbrix/ui/components/change";
import { TextArea, TextField } from "@qbrix/ui/components/field";
import { ObjectPage } from "@qbrix/ui/components/object-page";
import { useFrozen } from "@qbrix/ui/components/offline";
import { usePhone } from "@qbrix/ui/components/phone";
import { Sheet } from "@qbrix/ui/components/sheet";
import { CouldntLoad } from "@qbrix/ui/components/page-error";
import { SkeletonBlock, SkeletonText } from "@qbrix/ui/components/skeleton";
import { routes } from "@/config/routes";
import { changes } from "@/lib/api/changes";
import { inbox } from "@/lib/api/inbox";
import { loops } from "@/lib/api/loops";
import { queryKeys } from "@/lib/api/query-keys";
import { ApiError, type ChangeEntry } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/context";
import {
  approveLabel,
  askedHint,
  canAnswer,
  cycleShift,
  newOptions,
  raiseLine,
  startsCycle,
  type CycleShift,
  type ShiftRow,
} from "@/lib/change/answer";
import { appliedAddress } from "@/lib/change/address";
import { asSentence, type AnswerRefusal } from "@/lib/change/refusal";
import { toHistoryRow } from "@/lib/change/row";
import { percent } from "@/lib/loop/fact";
import { PhoneFrame } from "../shell/phone-frame";
import { ChangeResult } from "./change-result";
import { pageData } from "./page-data";
import { useAnswer } from "./use-answer";

const BODY = "max-w-[912px] px-6 py-8";
const WARNING = "flex flex-col gap-1 rounded-n-control bg-n-part-bg p-3";

function isMissing(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

function crumbs(entry?: ChangeEntry) {
  return [{ label: "Inbox", href: routes.inbox }, { label: entry?.target.name ?? "A change" }];
}

function Loading() {
  return (
    <ObjectPage crumbs={crumbs()} bodyClassName={BODY}>
      <div aria-busy className="flex flex-col gap-5">
        <SkeletonText type="label" width={160} />
        <SkeletonBlock height={64} className="max-w-[560px]" />
        <SkeletonText type="body" width={320} />
        <SkeletonBlock height={120} />
      </div>
    </ObjectPage>
  );
}

const RANKED = ["bg-n-ink", "bg-n-viz-2", "bg-n-viz-3"];

function tone(row: ShiftRow, rows: ShiftRow[], ranked: boolean): string {
  if (row.added) return "bg-n-new-fg";
  if (!ranked) return "bg-n-viz-3";
  const rank = rows.filter((other) => (other.share ?? 0) > (row.share ?? 0)).length;
  return RANKED[Math.min(rank, RANKED.length - 1)];
}

function Shares({ title, caption, rows, ranked }: { title: string; caption: string | null; rows: ShiftRow[]; ranked: boolean }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-n-panel border border-n-line p-4">
      <div className="n-label flex justify-between gap-2 font-normal">
        <span className="text-n-text-2">{title}</span>
        {caption && <span className="text-n-text-3">{caption}</span>}
      </div>
      {rows.map((row) => (
        <div key={row.key} className="grid grid-cols-[minmax(0,150px)_minmax(0,1fr)_32px] items-center gap-2">
          <span className={cn("n-support truncate", row.added ? "text-n-new-fg" : "text-n-text-1")}>{row.name}</span>
          <span className="h-1.5 overflow-hidden rounded-[3px] bg-n-fill-2">
            <span
              className={cn("block h-full", tone(row, rows, ranked))}
              style={{ width: `${Math.round((row.share ?? 0) * 100)}%` }}
            />
          </span>
          <span className="n-label text-right font-normal tabular-nums text-n-text-2">
            {row.share === null ? "—" : percent(row.share)}
          </span>
        </div>
      ))}
    </div>
  );
}

function WhatChanges({ shift, stacked }: { shift: CycleShift; stacked: boolean }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="n-support font-medium text-n-text-1">What changes</h3>
      <div className={cn("flex gap-4", stacked ? "flex-col gap-2.5" : "items-center")}>
        <Shares title={`Now · cycle ${shift.now.cycle}`} caption={shift.now.since && `since ${shift.now.since}`} rows={shift.now.rows} ranked />
        {!stacked && (
          <span aria-hidden className="n-body text-n-text-3">
            →
          </span>
        )}
        <Shares title={`After · cycle ${shift.after.cycle}`} caption={shift.after.caption} rows={shift.after.rows} ranked={false} />
      </div>
    </section>
  );
}

function NewOptions({ entry }: { entry: ChangeEntry }) {
  const added = newOptions(entry);
  if (added.length === 0) return null;
  return (
    <section className="flex flex-col rounded-n-panel border border-n-line">
      <div className="n-meta flex items-center gap-2 rounded-t-n-panel border-b border-n-line-2 bg-n-bg px-4 py-2">
        <Info size={12} className="text-n-new-fg" />
        <span className="text-n-text-1">{added.length === 1 ? "The new option" : "The new options"}</span>
        <span className="ml-auto text-n-text-3">as your app will receive it</span>
      </div>
      {added.map((option) => (
        <dl key={option.key} className="flex flex-wrap gap-6 px-4 py-3">
          <div className="flex flex-col gap-1">
            <dt className="n-label font-normal text-n-text-3">Name</dt>
            <dd className="n-support text-n-new-fg">{option.name}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="n-label font-normal text-n-text-3">Key</dt>
            <dd className="n-mono text-n-text-1">{option.key}</dd>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <dt className="n-label font-normal text-n-text-3">Config</dt>
            <dd className="n-mono break-all text-n-text-1">{option.config}</dd>
          </div>
        </dl>
      ))}
    </section>
  );
}

function BlockedBy({ refusal, now }: { refusal: AnswerRefusal; now: number }) {
  const router = useRouter();
  const later = useQuery({
    queryKey: queryKeys.changes.detail(refusal.laterId ?? ""),
    queryFn: () => changes.get(refusal.laterId ?? ""),
    enabled: refusal.laterId !== null,
  });
  return (
    <>
      <div role="alert" className={WARNING}>
        <p className="n-body font-medium text-n-part-fg">Can&apos;t approve this one now.</p>
        <p className="n-meta leading-[1.45] text-n-text-1">{asSentence(refusal.detail)}</p>
      </div>
      {later.data && (
        <section className="flex flex-col gap-2">
          <h3 className="n-label font-normal text-n-text-3">Blocked by</h3>
          <Change
            layout="history"
            change={toHistoryRow(later.data, now)}
            canEdit={false}
            onSelect={() => router.push(routes.change(later.data.id))}
            className="border-n-line"
          />
        </section>
      )}
    </>
  );
}

function RaiseLevel({
  line,
  hint,
  checked,
  onChange,
}: {
  line: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5">
      <span className="relative mt-0.5 flex size-4 shrink-0 items-center justify-center">
        <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="peer sr-only" />
        <span
          aria-hidden
          className={cn(
            "flex size-3.5 items-center justify-center rounded-[3px] border peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-n-ink",
            checked ? "border-n-ink bg-n-ink" : "border-n-line bg-n-surface",
          )}
        >
          {checked && <Check size={10} strokeWidth={3} className="text-n-on-ink" />}
        </span>
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="n-support text-n-text-1">{line}</span>
        <span className="n-meta text-n-text-3">{hint}</span>
      </span>
    </label>
  );
}

function DeclineStep({
  pending,
  onKeep,
  onDecline,
}: {
  pending: boolean;
  onKeep: () => void;
  onDecline: (reason?: string) => void;
}) {
  const [reason, setReason] = useState("");
  const decline = () => onDecline(reason.trim() || undefined);
  return (
    <div className="flex flex-col gap-3">
      <TextField
        label="Reason, optional"
        autoFocus
        maxLength={2000}
        value={reason}
        disabled={pending}
        onChange={(event) => setReason(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            decline();
          }
          if (event.key === "Escape") onKeep();
        }}
      />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" disabled={pending} onClick={onKeep}>
          Keep waiting
        </Button>
        <Button disabled={pending} onClick={decline}>
          Decline
        </Button>
      </div>
    </div>
  );
}

function DeclineSheet({
  open,
  pending,
  onKeep,
  onDecline,
}: {
  open: boolean;
  pending: boolean;
  onKeep: () => void;
  onDecline: (reason?: string) => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <Sheet
      open={open}
      onClose={onKeep}
      dismissable={!pending}
      title="Decline"
      actions={
        <>
          <Button variant="secondary" size="lg" className="h-12" disabled={pending} onClick={onKeep}>
            Keep waiting
          </Button>
          <Button size="lg" className="h-12" disabled={pending} onClick={() => onDecline(reason.trim() || undefined)}>
            Decline
          </Button>
        </>
      }
    >
      <TextArea
        label="Reason, optional"
        rows={3}
        maxLength={2000}
        value={reason}
        disabled={pending}
        onChange={(event) => setReason(event.target.value)}
      />
    </Sheet>
  );
}

export function ChangeBody({ entry, now, phone = false }: { entry: ChangeEntry; now: number; phone?: boolean }) {
  const { user } = useAuth();
  const frozen = useFrozen();
  const [declining, setDeclining] = useState(false);
  const [raise, setRaise] = useState(false);
  const { approve, decline, pending, refusalFor } = useAnswer();

  const answerable = canAnswer(entry, user);
  const mine = answerable && !frozen;
  const loopKey = entry.target.type === "loop" ? entry.target.key : null;
  const cycleStarts = startsCycle(entry);

  const results = useQuery({
    queryKey: queryKeys.loops.results(loopKey ?? "", "cycle"),
    queryFn: () => loops.results(loopKey ?? "", "cycle"),
    enabled: Boolean(loopKey && cycleStarts),
  });
  const asked = useQuery({
    queryKey: queryKeys.inbox.all,
    queryFn: () => inbox.get(),
    enabled: mine,
    staleTime: 0,
    select: (read) => read.waiting.find((item) => item.change?.id === entry.id)?.asked ?? null,
  });

  const data = pageData(entry, user, now);
  const refusal = refusalFor(entry.id);
  const shift = cycleStarts ? cycleShift(entry, results.data) : null;
  const raised = mine && asked.data && entry.via?.client ? raiseLine(entry.via.client, asked.data.raises) : null;

  return (
    <Change
      layout={phone ? "phone" : "inbox"}
      change={data}
      canEdit={mine}
      actions={
        declining && !phone
          ? undefined
          : {
              approve: refusal ? undefined : { label: approveLabel(entry), onSelect: () => approve(entry.id, raise) },
              decline: () => setDeclining(true),
            }
      }
      after={
        !mine ? undefined : declining && !phone ? (
          <DeclineStep
            pending={pending}
            onKeep={() => setDeclining(false)}
            onDecline={(reason) => decline(entry.id, reason)}
          />
        ) : raised && asked.data && !refusal ? (
          <RaiseLevel line={raised} hint={askedHint(asked.data)} checked={raise} onChange={setRaise} />
        ) : undefined
      }
    >
      {shift && <WhatChanges shift={shift} stacked={phone} />}
      {entry.status !== "declined" && <NewOptions entry={entry} />}
      {refusal && <BlockedBy refusal={refusal} now={now} />}
      {phone && mine && (
        <DeclineSheet
          open={declining}
          pending={pending}
          onKeep={() => setDeclining(false)}
          onDecline={(reason) => decline(entry.id, reason)}
        />
      )}
    </Change>
  );
}

export function ChangePageView({ id }: { id: string }) {
  const { user } = useAuth();
  const phone = usePhone();
  const router = useRouter();
  const [now] = useState(() => Date.now());
  // decided once, on the change as it was opened: one answered here stays to show its result
  const [away, setAway] = useState<string | null | undefined>(undefined);

  const detail = useQuery({
    queryKey: queryKeys.changes.detail(id),
    queryFn: () => changes.get(id),
    staleTime: 0,
    retry: (count, error) => !isMissing(error) && count < 1,
  });
  const entry = detail.data;

  useEffect(() => {
    if (entry && away === undefined) setAway(phone ? null : appliedAddress(entry));
  }, [entry, away, phone]);
  useEffect(() => {
    if (away) router.replace(away);
  }, [away, router]);

  if (isMissing(detail.error)) notFound();
  if (detail.isError && !entry) {
    return (
      <CouldntLoad
        requestId={detail.error instanceof ApiError ? detail.error.requestId : undefined}
        onRetry={() => detail.refetch()}
        home={{ href: routes.inbox, label: "Go to the inbox" }}
      />
    );
  }
  if (!entry || away !== null) return <Loading />;

  if (phone) {
    return (
      <PhoneFrame>
        {entry.decision ? (
          <ChangeResult key={entry.id} entry={entry} now={now} />
        ) : (
          <ChangeBody key={entry.id} entry={entry} now={now} phone />
        )}
      </PhoneFrame>
    );
  }

  const waitingOnSomeone = entry.status === "waiting" && !canAnswer(entry, user);

  return (
    <ObjectPage
      crumbs={crumbs(entry)}
      canEdit={!waitingOnSomeone}
      viewOnly={waitingOnSomeone ? `asked by ${entry.who.name ?? "someone"}'s connection` : undefined}
      bodyClassName={BODY}
    >
      <ChangeBody key={entry.id} entry={entry} now={now} />
    </ObjectPage>
  );
}
