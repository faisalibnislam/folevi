"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { withoutPurchaseHints } from "@/lib/nativeApp";
import { nativeToast } from "@/lib/engine/toasts";

type Tone = "neutral" | "success" | "error";
interface Toast {
  id: number;
  message: string;
  tone: Tone;
  action?: { label: string; onClick: () => void };
  /** Fading out: kept for the exit's 150ms, then removed. */
  leaving?: boolean;
}

/** How long a dismissed toast takes to fade out before it's removed. */
const EXIT_MS = 150;

const ToastContext = createContext<{ show: (message: string, opts?: { tone?: Tone; action?: Toast["action"]; duration?: number }) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  // A dismissed toast fades and drops a little (softer than its rise in), then goes.
  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), EXIT_MS);
  }, []);
  const show = useCallback(
    (message: string, opts?: { tone?: Tone; action?: Toast["action"]; duration?: number }) => {
      // The native apps show toasts themselves (native chrome mode, lib/engine/toasts.ts).
      if (nativeToast(withoutPurchaseHints(message), opts)) return;
      const id = Date.now() + Math.random();
      setToasts((t) => [...t.slice(-3), { id, message, tone: opts?.tone ?? "neutral", action: opts?.action }]);
      setTimeout(() => dismiss(id), opts?.duration ?? (opts?.action ? 8000 : 4500));
    },
    [dismiss],
  );
  const value = useMemo(() => ({ show }), [show]);
  // Errors from work outside any screen (the background uploader: lib/app/state.tsx) arrive as a window event.
  useEffect(() => {
    const onError = (e: Event) => {
      const message = (e as CustomEvent<unknown>).detail;
      if (typeof message === "string" && message) show(message, { tone: "error", duration: 8000 });
    };
    window.addEventListener("folevi:error", onError);
    return () => window.removeEventListener("folevi:error", onError);
  }, [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* (Clear of the side insets: a closed iPhone Duo's status bar runs down the right edge. Past a fold: globals.css.) */}
      <div className="ui-toasts pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]" role="region" aria-label="Notifications">
        <div aria-live="polite" className="contents">
          {toasts.map((t) => (
            <div
              key={t.id}
              role={t.tone === "error" ? "alert" : "status"}
              aria-hidden={t.leaving || undefined}
              // Panel corners: the action button's 6px corners sit 8px in (6 + 8 = 14).
              className={`flex max-w-md items-center gap-3 rounded-panel py-2 pl-5 pr-2.5 text-subheadline font-medium shadow-[var(--shadow-edge),var(--shadow-floating)] animate-[folio-rise_180ms_var(--ease-folio)] transition-[opacity,translate] duration-150 ease-out ${
                t.leaving ? "pointer-events-none translate-y-1 opacity-0" : "pointer-events-auto"
              } ${
                t.tone === "error" ? "bg-danger-soft text-ink" : t.tone === "success" ? "bg-success-soft text-ink" : "bg-[var(--color-accent-strong)] text-[var(--color-accent-ink)]"
              }`}
            >
              <span className="flex-1">{withoutPurchaseHints(t.message)}</span>
              {t.action ? (
                <button
                  type="button"
                  className="ui-hit rounded-chip bg-[color-mix(in_oklab,currentColor_14%,transparent)] px-3 py-1 font-semibold hover:bg-[color-mix(in_oklab,currentColor_22%,transparent)]"
                  onClick={() => {
                    t.action!.onClick();
                    dismiss(t.id);
                  }}
                >
                  {t.action.label}
                </button>
              ) : null}
              {/* 24px, and 44px to a finger (an invisible edge around it, so the toast keeps its height). */}
              <button
                type="button"
                aria-label="Dismiss"
                title="Dismiss"
                className="relative grid size-6 flex-none place-items-center rounded-chip opacity-70 transition-[opacity,background-color] hover:bg-[color-mix(in_oklab,currentColor_14%,transparent)] hover:opacity-100 pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5"
                onClick={() => dismiss(t.id)}
              >
                <X size={14} aria-hidden />
              </button>
            </div>
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast outside ToastProvider");
  return ctx;
}

/** Converts Convex errors into short, human messages. */
export function errorMessage(error: unknown): string {
  const data = (error as { data?: { message?: string; code?: string } })?.data;
  // In the iOS app, a server message's "Upgrade in Settings → Plan & billing." goes (lib/nativeApp.ts).
  if (data?.message) return withoutPurchaseHints(data.message);
  if (error instanceof Error && /network|fetch|offline/i.test(error.message)) return "You're offline. Your changes are kept on this device.";
  return "Something went wrong. Please try again.";
}
