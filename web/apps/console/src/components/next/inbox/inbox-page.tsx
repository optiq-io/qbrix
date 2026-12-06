"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ObjectPage } from "@qbrix/ui/next/object-page";
import { useFrozen } from "@qbrix/ui/next/offline";
import { usePhone } from "@qbrix/ui/next/phone";
import { CouldntLoad } from "@qbrix/ui/next/page-error";
import { Header } from "@/components/next/header/header";
import { routes } from "@/config/routes";
import { changes } from "@/lib/api/changes";
import { inbox } from "@/lib/api/inbox";
import { usePageReady } from "@/lib/api/page-ready";
import { queryKeys } from "@/lib/api/query-keys";
import { ApiError, type Inbox } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/context";
import { canUndo } from "@/lib/change/row";
import { isWarning } from "@/lib/alert/alert";
import {
  clearEyebrow,
  inboxSections,
  isSelectable,
  launchKey,
  type InboxRow,
  type InboxSections,
} from "@/lib/inbox/item";
import { ChangeBody } from "../change/change-page";
import { PhoneFrame } from "../shell/phone-frame";
import { useChangeKeys } from "../change/use-keyboard";
import { AlertBody } from "./alert-body";
import { InboxList, WebhookHint } from "./inbox-list";
import { InboxRowView } from "./inbox-row";
import { PhoneInboxRow } from "./phone-row";
import { ResumeStep, UndoStep } from "./inbox-step";
import { SuggestionBody } from "./suggestion-body";
import { INBOX_BODY, INBOX_LIST, INBOX_PANE, InboxLoading } from "./loading";

const POLL_MS = 30_000;
const CLOCK_MS = 60_000;

const CLEAR_HINT =
  "When a connection asks first, its change opens here with what it will do, and you approve or decline it in place.";

export function InboxPage() {
  const read = useQuery({
    queryKey: queryKeys.inbox.all,
    queryFn: () => inbox.get(),
    // the global five minutes would hide a change asked a moment ago
    staleTime: 0,
    refetchInterval: POLL_MS,
  });
  const ready = usePageReady([read]);
  const phone = usePhone();

  if (read.isError && !read.data) {
    return (
      <CouldntLoad
        requestId={read.error instanceof ApiError ? read.error.requestId : undefined}
        onRetry={() => read.refetch()}
        home={{ href: routes.next.home, label: "Go to loops" }}
      />
    );
  }
  if (!ready || !read.data) return <InboxLoading />;
  return phone ? <PhoneInbox read={read.data} /> : <InboxFrame read={read.data} />;
}

function useClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function PhoneInbox({ read }: { read: Inbox }) {
  const { user } = useAuth();
  const now = useClock();
  const sections = useMemo(() => inboxSections(read, now), [read, now]);

  return (
    <PhoneFrame title="Inbox" className="gap-6 px-2 pb-6">
      <InboxList
        sections={sections}
        viewer={user?.role === "viewer"}
        renderRow={(row) => <PhoneInboxRow key={row.key} row={row} />}
      />
      {!read.webhook.configured && (
        <div className="mt-auto px-1">
          <WebhookHint admin={user?.role === "admin"} />
        </div>
      )}
    </PhoneFrame>
  );
}

type Step = { kind: "undo" | "resume"; key: string } | null;

function InboxFrame({ read }: { read: Inbox }) {
  const { user } = useAuth();
  const frozen = useFrozen();
  const params = useSearchParams();
  const viewer = user?.role === "viewer";
  const canEdit = !viewer && !frozen;

  const now = useClock();

  const sections: InboxSections = useMemo(() => inboxSections(read, now), [read, now]);
  const selectable = useMemo(
    () => [...sections.waiting, ...sections.alerts, ...sections.notified, ...sections.suggestions].filter(isSelectable),
    [sections],
  );

  const [picked, setPicked] = useState<string | null>(null);
  const [step, setStep] = useState<Step>(null);
  const addressedAlert = params.get("alert");
  const suggestion = params.get("suggestion");
  const addressedSuggestion = suggestion ? launchKey(suggestion) : null;
  const chosen = picked ?? params.get("change") ?? addressedAlert ?? addressedSuggestion;
  const selected = chosen ?? sections.waiting[0]?.key ?? null;
  const listed = selectable.find((row) => row.key === selected);
  const warning = listed?.kind === "alert" ? listed.alert : undefined;
  const launch = listed?.kind === "launch" ? listed : undefined;

  // holds the first waiting change open once it is answered and leaves the list
  useEffect(() => {
    if (!chosen && sections.waiting[0]) setPicked(sections.waiting[0].key);
  }, [chosen, sections.waiting]);

  const direct = useQuery({
    queryKey: queryKeys.changes.detail(selected ?? ""),
    queryFn: () => changes.get(selected ?? ""),
    enabled: Boolean(selected) && !listed && selected !== addressedAlert && selected !== addressedSuggestion,
  });
  const entry = listed?.kind === "change" ? listed.entry : listed ? undefined : direct.data;

  const select = (key: string) => {
    const row = selectable.find((candidate) => candidate.key === key);
    setPicked(key);
    setStep(null);
    const param = row?.kind === "launch" ? `suggestion=${row.loopKey}` : `${row?.kind === "alert" ? "alert" : "change"}=${key}`;
    window.history.replaceState(null, "", `${routes.next.inbox}?${param}`);
  };

  const openUndo = (row: InboxRow) => {
    if (row.key !== selected) select(row.key);
    setStep({ kind: "undo", key: row.key });
  };

  useChangeKeys({
    keys: selectable.map((row) => row.key),
    selected,
    onSelect: select,
    onUndo: () => {
      if (canEdit && listed?.kind === "change" && listed.section === "notified" && canUndo(listed.entry)) openUndo(listed);
    },
    onEscape: () => setStep(null),
  });

  const renderRow = (row: InboxRow) => {
    const open = step?.key === row.key;
    if (row.kind === "launch") {
      return <InboxRowView key={row.key} row={row} selected={row.key === selected} onSelect={() => select(row.key)} />;
    }
    if (row.kind === "alert" && row.section === "notified") {
      return <InboxRowView key={row.key} row={row} selected={false} />;
    }
    if (row.kind === "alert" && isWarning(row.alert)) {
      return (
        <InboxRowView key={row.key} row={row} selected={row.key === selected} action="open" onSelect={() => select(row.key)} />
      );
    }
    if (row.kind === "alert") {
      return (
        <InboxRowView
          key={row.key}
          row={row}
          selected={false}
          action={canEdit ? "resume" : undefined}
          onAction={() => setStep({ kind: "resume", key: row.key })}
        >
          {open && <ResumeStep alert={row.alert} now={now} onClose={() => setStep(null)} />}
        </InboxRowView>
      );
    }
    const undoable = canEdit && row.section === "notified" && canUndo(row.entry);
    return (
      <InboxRowView
        key={row.key}
        row={row}
        selected={row.key === selected}
        action={undoable ? "undo" : undefined}
        onSelect={() => select(row.key)}
        onAction={() => openUndo(row)}
      >
        {open && undoable && <UndoStep entry={row.entry} onClose={() => setStep(null)} />}
      </InboxRowView>
    );
  };

  return (
    <ObjectPage
      crumbs={[{ label: "Inbox" }]}
      canEdit={canEdit}
      viewOnly={viewer ? "Ask a member to resume a paused loop" : undefined}
      bodyClassName={INBOX_BODY}
    >
      <div className={INBOX_LIST}>
        <InboxList sections={sections} viewer={viewer} renderRow={renderRow} />
        {!read.webhook.configured && (
          <div className="mt-auto px-1 pb-1">
            <WebhookHint admin={user?.role === "admin"} />
          </div>
        )}
      </div>
      <div className={INBOX_PANE}>
        {warning ? (
          <AlertBody key={warning.id} alert={warning} now={now} />
        ) : launch ? (
          <SuggestionBody key={launch.key} row={launch} canEdit={canEdit} />
        ) : entry ? (
          <ChangeBody key={entry.id} entry={entry} now={now} />
        ) : selected && chosen && direct.isError ? (
          <p className="n-body text-n-text-2">This change doesn&apos;t exist, or isn&apos;t in this workspace.</p>
        ) : selected && chosen ? null : (
          <Header
            eyebrow={clearEyebrow(sections)}
            pulse="idle"
            row={{ name: "Your inbox", phrase: "is clear.", hint: CLEAR_HINT, pulse: "idle" }}
          />
        )}
      </div>
    </ObjectPage>
  );
}
