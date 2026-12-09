"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Consequence } from "@qbrix/ui/next/staged";

export type StagedAction =
  | "launch"
  | "delete"
  | "resume"
  | "start"
  | "reset"
  | "commit"
  | "reopen"
  | "pause"
  | "retire";

/** actions that show their consequence first, one open at a time. `state` is what they
    depend on: when it moves, say another person got there first, an open block closes */
export function useStagedAction(state: string) {
  const [staging, setStaging] = useState<StagedAction | null>(null);
  const opened = useRef<StagedAction | null>(null);
  const returnFocus = useRef<StagedAction | null>(null);
  const triggers = useRef(new Map<string, (button: HTMLButtonElement | null) => void>());

  useEffect(() => setStaging(null), [state]);

  // the action hides while its block is open, so it comes back as a new element
  const actionRef = useCallback((button: HTMLButtonElement | null) => {
    if (!button || !returnFocus.current) return;
    returnFocus.current = null;
    button.focus();
  }, []);

  /** where focus returns when one of `actions` is cancelled: its own button, or the one standing in for a menu item */
  const triggerRef = useCallback((...actions: StagedAction[]) => {
    const key = actions.join(" ");
    let ref = triggers.current.get(key);
    if (!ref) {
      ref = (button) => {
        if (!button || !returnFocus.current || !actions.includes(returnFocus.current)) return;
        returnFocus.current = null;
        button.focus();
      };
      triggers.current.set(key, ref);
    }
    return ref;
  }, []);

  return {
    staging,
    actionRef,
    triggerRef,
    open: useCallback((action: StagedAction) => {
      opened.current = action;
      returnFocus.current = null;
      setStaging(action);
    }, []),
    cancel: useCallback(() => {
      returnFocus.current = opened.current;
      setStaging(null);
    }, []),
    finish: useCallback(() => setStaging(null), []),
  };
}

export function StagedPanel({
  title,
  field,
  action,
  stacked,
  children,
}: {
  title: string;
  field?: React.ReactNode;
  action: React.ReactNode;
  stacked?: boolean;
  children: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panel.current?.focus();
    panel.current?.scrollIntoView({ block: "nearest" });
  }, []);

  return (
    <div ref={panel} tabIndex={-1} className="rounded-n-panel outline-none">
      <Consequence title={title} field={field} action={action} stacked={stacked}>
        {children}
      </Consequence>
    </div>
  );
}
