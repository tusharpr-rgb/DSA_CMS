"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

export type ToastTone = "error" | "success" | "info" | "warning";

export type ToastItem = {
  id: number;
  message: string;
  tone: ToastTone;
  duration: number;
};

type ToastContextValue = {
  push: (message: string, tone?: ToastTone, duration?: number) => void;
  dismiss: (id: number) => void;
  clear: () => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const TOAST_EVENT = "msi:toast";

/**
 * Global helper so any client component (even outside a React hook or inside
 * plain helper callbacks) can push a top-right notification popup.
 */
export function notifyToast(message: string, tone: ToastTone = "info", duration?: number) {
  if (typeof window === "undefined") return;
  const text = String(message || "").trim();
  if (!text) return;
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: { message: text, tone, duration } }));
}

export function inferToastTone(message: string): ToastTone {
  const lower = message.toLowerCase();
  if (/(fail|error|invalid|cannot|could not|unable|denied|restricted|expired|mismatch|required|must |missing|unavailable|not found|not linked|cancelled|rejected|wrong)/.test(lower)) {
    return "error";
  }
  if (/(warn|fix validation|already |needs)/.test(lower)) {
    return "warning";
  }
  if (/(saved|created|updated|added|sent|completed|approved|published|activated|connected|reset|copied|loaded|marked|done|success|submitted|uploaded|retried|removed|deleted|revoked|changed|resumed|moved|refreshed|arranged|prepared)/.test(lower)) {
    return "success";
  }
  return "info";
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (context) return context;
  return {
    push: (message, tone = "info", duration) => notifyToast(message, tone, duration),
    dismiss: () => undefined,
    clear: () => undefined,
  };
}

/**
 * Fires a top-right toast whenever a string state changes to a non-empty value,
 * then clears the source state so the popup doesn't reappear on unrelated renders.
 */
export function useToastSignal(message: string, tone: ToastTone, clear?: () => void) {
  const lastRef = useRef("");
  useEffect(() => {
    const text = message.trim();
    if (!text) {
      lastRef.current = "";
      return;
    }
    if (lastRef.current === text && !clear) return;
    lastRef.current = text;
    notifyToast(text, tone);
    clear?.();
  }, [message, tone, clear]);
}

const DEFAULT_DURATIONS: Record<ToastTone, number> = {
  error: 6500,
  warning: 5500,
  success: 4200,
  info: 4200,
};

const TONE_META: Record<ToastTone, { icon: typeof AlertCircle; accent: string; iconBg: string; bar: string; role: "alert" | "status"; label: string }> = {
  error: {
    icon: AlertCircle,
    accent: "toast-error",
    iconBg: "bg-rose-50 text-[#E21521]",
    bar: "bg-[#E21521]",
    role: "alert",
    label: "Error",
  },
  success: {
    icon: CheckCircle2,
    accent: "toast-success",
    iconBg: "bg-emerald-50 text-emerald-600",
    bar: "bg-emerald-500",
    role: "status",
    label: "Success",
  },
  warning: {
    icon: AlertTriangle,
    accent: "toast-warning",
    iconBg: "bg-amber-50 text-amber-600",
    bar: "bg-amber-500",
    role: "status",
    label: "Notice",
  },
  info: {
    icon: Info,
    accent: "toast-info",
    iconBg: "bg-blue-50 text-blue-600",
    bar: "bg-blue-500",
    role: "status",
    label: "Info",
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<(ToastItem & { closing?: boolean })[]>([]);
  const idRef = useRef(1);
  const timersRef = useRef<Map<number, number>>(new Map());
  const pausedRef = useRef<Set<number>>(new Set());

  const removeNow = useCallback((id: number) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      window.clearTimeout(existing);
      timersRef.current.delete(id);
    }
    pausedRef.current.delete(id);
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const dismiss = useCallback((id: number) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      window.clearTimeout(existing);
      timersRef.current.delete(id);
    }
    setItems((current) => current.map((item) => item.id === id ? { ...item, closing: true } : item));
    window.setTimeout(() => removeNow(id), 220);
  }, [removeNow]);

  const scheduleClose = useCallback((id: number, delay: number) => {
    const existing = timersRef.current.get(id);
    if (existing) window.clearTimeout(existing);
    timersRef.current.set(id, window.setTimeout(() => dismiss(id), delay));
  }, [dismiss]);

  const push = useCallback((message: string, tone: ToastTone = "info", duration?: number) => {
    const text = String(message || "").trim();
    if (!text) return;
    const resolvedDuration = duration ?? DEFAULT_DURATIONS[tone];
    setItems((current) => {
      const duplicate = current.find((item) => !item.closing && item.message === text && item.tone === tone);
      if (duplicate) {
        scheduleClose(duplicate.id, resolvedDuration);
        return current;
      }
      const id = idRef.current++;
      const next = [{ id, message: text, tone, duration: resolvedDuration }, ...current].slice(0, 5);
      const removed = current.slice(4);
      for (const old of removed) {
        const timer = timersRef.current.get(old.id);
        if (timer) window.clearTimeout(timer);
        timersRef.current.delete(old.id);
      }
      window.setTimeout(() => {
        if (!pausedRef.current.has(id)) scheduleClose(id, resolvedDuration);
      }, 0);
      return next;
    });
  }, [scheduleClose]);

  const clear = useCallback(() => {
    for (const timer of timersRef.current.values()) window.clearTimeout(timer);
    timersRef.current.clear();
    pausedRef.current.clear();
    setItems([]);
  }, []);

  useEffect(() => {
    const handleEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string; tone?: ToastTone; duration?: number }>).detail;
      if (detail?.message) push(detail.message, detail.tone || "info", detail.duration);
    };
    window.addEventListener(TOAST_EVENT, handleEvent);
    return () => {
      window.removeEventListener(TOAST_EVENT, handleEvent);
      for (const timer of timersRef.current.values()) window.clearTimeout(timer);
      timersRef.current.clear();
    };
  }, [push]);

  return (
    <ToastContext.Provider value={{ push, dismiss, clear }}>
      {children}
      <div
        aria-label="Notifications"
        className="pointer-events-none fixed right-3 top-3 z-[200] flex w-[min(390px,calc(100vw-1.5rem))] flex-col gap-2 sm:right-4 sm:top-4"
      >
        {items.map((item) => {
          const meta = TONE_META[item.tone];
          const Icon = meta.icon;
          return (
            <div
              key={item.id}
              role={meta.role}
              aria-live={item.tone === "error" ? "assertive" : "polite"}
              onMouseEnter={() => {
                pausedRef.current.add(item.id);
                const timer = timersRef.current.get(item.id);
                if (timer) {
                  window.clearTimeout(timer);
                  timersRef.current.delete(item.id);
                }
              }}
              onMouseLeave={() => {
                pausedRef.current.delete(item.id);
                if (!item.closing) scheduleClose(item.id, 2200);
              }}
              className={`toast-card ${meta.accent} ${item.closing ? "toast-exit" : "toast-enter"} pointer-events-auto relative overflow-hidden border bg-white/95 shadow-xl backdrop-blur-md`}
            >
              <div className="flex items-start gap-2.5 px-3.5 py-3">
                <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${meta.iconBg}`}>
                  <Icon size={14} strokeWidth={2.2} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">{meta.label}</p>
                  <p className="mt-0.5 break-words text-[12px] font-medium leading-[1.45] text-slate-800">{item.message}</p>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => dismiss(item.id)}
                  className="-mr-1 -mt-0.5 grid h-6 w-6 shrink-0 place-items-center text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X size={13} />
                </button>
              </div>
              {!item.closing && (
                <div className="h-[2px] w-full bg-slate-100/80">
                  <div
                    className={`toast-progress h-full origin-left ${meta.bar}`}
                    style={{ animationDuration: `${item.duration}ms` }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
