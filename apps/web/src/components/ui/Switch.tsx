"use client";

/**
 * An on/off switch in the app's neutral chrome: the heading colour when on, like a ticked Checkbox (dark in light
 * mode, light in dark mode, its thumb the canvas). Off, the thumb is white in light mode and the muted ink in dark
 * mode: a white thumb there was the brightest thing on the row, so an off switch read as on next to an on one
 * (2026-12-03).
 */
export function Switch({ checked, onChange, label, describedBy, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; describedBy?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`ui-hit relative inline-flex h-6 w-10 flex-none items-center rounded-chip transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:opacity-50 ${
        checked ? "bg-heading enabled:hover:bg-[color-mix(in_oklab,var(--color-heading)_84%,transparent)]" : "bg-[color-mix(in_oklab,var(--color-ink)_22%,transparent)] enabled:hover:bg-[color-mix(in_oklab,var(--color-ink)_32%,transparent)]"
      }`}
    >
      <span aria-hidden className={`inline-block h-5 w-5 rounded-tiny shadow-[var(--shadow-raised)] transition-transform duration-150 ${checked ? "translate-x-[18px] bg-canvas" : "translate-x-[2px] bg-white dark:bg-muted"}`} />
    </button>
  );
}
