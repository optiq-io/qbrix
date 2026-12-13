"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "../lib/utils";
import { Button, buttonClass } from "./button";
import { PANEL } from "./overlay";

type ToastType = "success" | "error" | "info";

export type ToastAction = {
  label: string;
  href?: string;
  onClick?: () => void;
};

export type RichToast = {
  type?: ToastType;
  title?: string;
  message: string;
  hint?: string;
  action?: ToastAction;
  durationMs?: number;
};

type ToastEntry = RichToast & { id: string; type: ToastType };

interface ToastContextValue {
  toast: (message: string, type?: ToastType) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
  errorRich: (payload: Omit<RichToast, "type">) => void;
  show: (payload: RichToast) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

let toastId = 0;

const DEFAULT_DURATION_MS: Record<ToastType, number> = {
  success: 4000,
  info: 4000,
  error: 8000,
};

const ICON = {
  success: [CheckCircle2, "text-n-ok-fg"],
  error: [AlertCircle, "text-n-no-fg"],
  info: [Info, "text-n-text-3"],
} as const;

/** holds the app's toasts and renders them in a console scope of their own, so a toast
    raised on any page, inside the console's root or not, reads the same */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const show = useCallback((payload: RichToast) => {
    const id = String(++toastId);
    setToasts((prev) => [...prev, { ...payload, id, type: payload.type ?? "info" }]);
  }, []);

  const toast = useCallback((message: string, type: ToastType = "info") => show({ message, type }), [show]);

  const value: ToastContextValue = {
    toast,
    success: useCallback((message: string) => toast(message, "success"), [toast]),
    error: useCallback((message: string) => toast(message, "error"), [toast]),
    info: useCallback((message: string) => toast(message, "info"), [toast]),
    errorRich: useCallback((payload: Omit<RichToast, "type">) => show({ ...payload, type: "error" }), [show]),
    show,
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div data-console="next" className="contents">
        <div className="fixed inset-x-4 bottom-4 z-[100] flex flex-col-reverse gap-2 sm:left-auto sm:w-[360px]">
          {toasts.map((t) => (
            <ToastItem key={t.id} toast={t} dismiss={dismiss} />
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (context === undefined) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
}

function useToastTimer(toast: ToastEntry, onDismiss: () => void) {
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const duration = toast.durationMs ?? DEFAULT_DURATION_MS[toast.type];
    timerRef.current = setTimeout(onDismiss, duration);
    return () => clearTimeout(timerRef.current);
  }, [onDismiss, toast.durationMs, toast.type]);
}

function ToastItem({ toast, dismiss }: { toast: ToastEntry; dismiss: (id: string) => void }) {
  const onDismiss = useCallback(() => dismiss(toast.id), [dismiss, toast.id]);
  useToastTimer(toast, onDismiss);
  const [Icon, tone] = ICON[toast.type];
  const action = toast.action;

  return (
    <div
      role={toast.type === "error" ? "alert" : "status"}
      className={cn(PANEL, "flex items-start gap-2.5 p-3 shadow-[0_8px_24px_#0000001f]")}
    >
      <Icon size={15} className={cn("mt-0.5 shrink-0", tone)} />
      <div className="n-body flex min-w-0 flex-1 flex-col gap-0.5">
        {toast.title && <span className="font-medium text-n-text-1">{toast.title}</span>}
        <span className={cn("break-words", toast.title ? "text-n-text-2" : "text-n-text-1")}>
          {toast.message}
        </span>
        {toast.hint && <span className="n-meta text-n-text-3">{toast.hint}</span>}
        {action &&
          (action.href ? (
            <a href={action.href} onClick={onDismiss} className={buttonClass("secondary", "sm", "mt-1.5 self-start")}>
              {action.label}
            </a>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="mt-1.5 self-start"
              onClick={() => {
                action.onClick?.();
                onDismiss();
              }}
            >
              {action.label}
            </Button>
          ))}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        className="shrink-0 rounded-n-chip p-0.5 text-n-text-3 hover:text-n-text-1"
      >
        <X size={14} />
      </button>
    </div>
  );
}
