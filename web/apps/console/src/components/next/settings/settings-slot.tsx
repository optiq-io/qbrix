"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { createPortal } from "react-dom";

/** places in the frame a page fills: the breadcrumb's last crumb, the top bar's actions, and the staged bar under it */
export type SlotName = "crumb" | "actions" | "staged";

type Slots = Record<SlotName, HTMLElement | null>;
type Setters = Record<SlotName, (element: HTMLElement | null) => void>;

const SlotContext = createContext<{ slots: Slots; setters: Setters } | null>(null);

export function SettingsSlots({ children }: { children: React.ReactNode }) {
  const [crumb, setCrumb] = useState<HTMLElement | null>(null);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [staged, setStaged] = useState<HTMLElement | null>(null);

  const value = useMemo(
    () => ({
      slots: { crumb, actions, staged },
      setters: { crumb: setCrumb, actions: setActions, staged: setStaged },
    }),
    [crumb, actions, staged],
  );

  return <SlotContext.Provider value={value}>{children}</SlotContext.Provider>;
}

function useSlots() {
  const context = useContext(SlotContext);
  if (!context) throw new Error("settings slots are only inside the settings frame");
  return context;
}

export function SlotTarget({ name, className }: { name: SlotName; className?: string }) {
  return <div ref={useSlots().setters[name]} className={className} />;
}

export function SettingsSlot({ name, children }: { name: SlotName; children: React.ReactNode }) {
  const element = useSlots().slots[name];
  return element ? createPortal(children, element) : null;
}
