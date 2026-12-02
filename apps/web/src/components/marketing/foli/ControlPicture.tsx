"use client";

import { useState } from "react";
import { Cloud, KeyRound, Laptop } from "lucide-react";
import { AiIcon } from "@/components/ai/AiIcon";
import { cx } from "../ui";

/*
 * Settings > Foli AI, drawn small and working: the switch for yourself, where requests go (Folevi Cloud's
 * credits, your own key, or Apple Intelligence in a library on this Mac), memory, and the workspace switch
 * owners and admins have. Nothing here is saved; it shows what each choice means.
 */

type Route = "cloud" | "key" | "device";

const ROUTES: { id: Route; label: string; icon: typeof Cloud; note: string }[] = [
  { id: "cloud", label: "Folevi Cloud", icon: Cloud, note: "Uses your plan’s AI credits." },
  { id: "key", label: "Your key", icon: KeyRound, note: "OpenAI, Anthropic or Google. No credits." },
  { id: "device", label: "This Mac", icon: Laptop, note: "Apple Intelligence, in a library on this Mac. Nothing leaves it." },
];

function Switch({ on, label, hint, onChange, disabled }: { on: boolean; label: string; hint?: string; onChange: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={onChange}
      className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left enabled:hover:bg-(--glass-hover) disabled:opacity-45"
    >
      <span className="min-w-0 flex-1">
        <span className="block mk-ui-13 font-medium text-(--color-heading)">{label}</span>
        {hint ? <span className="block mk-ui-12 text-muted">{hint}</span> : null}
      </span>
      <span
        aria-hidden="true"
        className={cx(
          "relative h-[22px] w-[38px] flex-none rounded-chip transition-colors duration-200 motion-reduce:transition-none",
          on ? "bg-(--color-heading)" : "bg-(--color-line-strong)",
        )}
      >
        <span
          className={cx(
            "absolute top-[3px] size-4 rounded-chip bg-(--color-canvas) shadow-(--shadow-control) transition-transform duration-200 motion-reduce:transition-none",
            on ? "translate-x-[19px]" : "translate-x-[3px]",
          )}
        />
      </span>
    </button>
  );
}

export function ControlPicture() {
  const [ai, setAi] = useState(true);
  const [route, setRoute] = useState<Route>("key");
  const [memory, setMemory] = useState(true);
  const [workspace, setWorkspace] = useState(true);
  const current = ROUTES.find((r) => r.id === route)!;

  return (
    <div role="group" aria-label="A working sample of Settings, Foli AI. Try the switches." className="mk-app-pop mx-auto w-full max-w-[440px] overflow-hidden rounded-panel">
      <div className="flex items-center gap-2 border-b border-(--color-line) px-4 py-3">
        <AiIcon size={15} />
        <p className="flex-1 mk-ui-13 font-semibold text-(--color-heading)">Settings · Foli AI</p>
      </div>

      <Switch on={ai} label="Foli AI" hint={ai ? "On for you" : "Off. Nothing is sent to an AI model."} onChange={() => setAi((v) => !v)} />

      <div className={cx("border-t border-(--color-line) px-4 py-3", !ai && "opacity-45")}>
        <p className="mk-ui-12 font-medium text-muted" id="foli-route">
          Runs on
        </p>
        <div role="radiogroup" aria-labelledby="foli-route" className="mt-2 grid grid-cols-3 gap-1 rounded-control bg-(--color-surface-sunken) p-1">
          {ROUTES.map((r) => (
            <button
              key={r.id}
              type="button"
              role="radio"
              aria-checked={route === r.id}
              disabled={!ai}
              onClick={() => setRoute(r.id)}
              className={cx(
                "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-small px-1 mk-ui-12 font-medium",
                route === r.id ? "bg-(--color-surface) text-(--color-heading) shadow-(--shadow-control)" : "text-muted hover:text-ink",
              )}
            >
              <r.icon size={14} aria-hidden="true" />
              {r.label}
            </button>
          ))}
        </div>
        <p className="mt-2 min-h-[2.9em] mk-ui-12 text-ink" aria-live="polite">
          {current.note}
        </p>
      </div>

      <div className="border-t border-(--color-line)">
        <Switch on={ai && memory} disabled={!ai} label="Memory" hint="Only what you save" onChange={() => setMemory((v) => !v)} />
      </div>

      <div className="border-t border-(--color-line) bg-(--color-surface-sunken)">
        <Switch
          on={workspace}
          label="Foli AI in Studio"
          hint={workspace ? "Workspace owners and admins decide" : "Off for everyone in this workspace"}
          onChange={() => setWorkspace((v) => !v)}
        />
      </div>
    </div>
  );
}
