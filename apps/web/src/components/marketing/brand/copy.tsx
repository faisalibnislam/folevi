"use client";

import { Check, Copy, Link2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cx } from "../ui";

/** Copies text and reports it for two seconds: "copied", or "failed" when the browser refuses. */
function useCopy() {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const copy = async (text: string) => {
    let next: "copied" | "failed" = "copied";
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      next = "failed";
    }
    setState(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  };
  return [state, copy] as const;
}

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-focus";

/** A value that can be selected as text, with a button that copies it. */
export function CopyValue({ value, label, className }: { value: string; /** What it is, for screen readers ("Heading, HEX"). */ label: string; className?: string }) {
  const [state, copy] = useCopy();
  return (
    <span className={cx("flex min-w-0 items-center justify-between gap-1", className)}>
      <span className="min-w-0 select-all truncate mk-text-caption tabular-nums text-ink">{value}</span>
      <button
        type="button"
        onClick={() => void copy(value)}
        aria-label={`Copy ${value} (${label})`}
        className={cx("grid size-7 flex-none pointer-coarse:size-11 place-items-center rounded-chip text-muted transition-colors hover:bg-(--color-surface-sunken) hover:text-(--color-heading)", FOCUS)}
      >
        {state === "copied" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      </button>
      <span role="status" className="sr-only">
        {state === "copied" ? `Copied ${value}` : state === "failed" ? "Couldn’t copy. Select the value instead." : ""}
      </span>
    </span>
  );
}

/** Copies the address of a section. */
export function CopyLink({ id, name }: { id: string; name: string }) {
  const [state, copy] = useCopy();
  return (
    <button
      type="button"
      onClick={() => void copy(`${location.origin}${location.pathname}#${id}`)}
      aria-label={`Copy link to ${name}`}
      className={cx("inline-flex h-9 flex-none items-center gap-2 rounded-control px-2.5 mk-text-small text-muted transition-colors hover:bg-(--color-surface-sunken) hover:text-(--color-heading) pointer-coarse:h-11", FOCUS)}
    >
      {state === "copied" ? <Check size={16} aria-hidden /> : <Link2 size={16} aria-hidden />}
      <span role="status">{state === "copied" ? "Link copied" : state === "failed" ? "Couldn’t copy" : <span className="max-sm:sr-only">Copy link</span>}</span>
    </button>
  );
}
