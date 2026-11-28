"use client";

// Settings > Import's progress while an import runs: a bar, "Importing 120 of 340 notes", the folder it's in, a
// time estimate once there's enough to go on, and Stop (what's imported stays). The Mac's native section shows
// the same (apps/native-kit/Sources/FoleviMac/Views/Settings/ImportProgressView.swift).
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import type { ImportStep } from "@/lib/import/run";
import { countText, percentDone, timeLeftText, type ImportClock } from "@/lib/import/progress";

export function ImportProgress({ step, clock, noun, status, onStop, stopping }: { step: ImportStep | null; clock: ImportClock | null; noun: { one: string; many: string }; status?: string; onStop?: () => void; stopping?: boolean }) {
  // The estimate moves on between pages too.
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const total = step?.total ?? 0;
  const done = step?.done ?? 0;
  const left = step && clock ? timeLeftText(clock.remaining(total)) : null;
  const line = step && total ? countText(done, total, noun) : (status ?? "");
  return (
    <div className="mt-3" data-testid="import-progress">
      <div
        className="h-1.5 overflow-hidden rounded-tiny bg-sunken"
        role="progressbar"
        aria-label={`Importing ${noun.many}`}
        aria-valuemin={0}
        aria-valuemax={total || 1}
        aria-valuenow={done}
        aria-valuetext={step && total ? `${done} of ${total}` : undefined}
      >
        <div className="h-full rounded-tiny bg-heading transition-[width] duration-300" style={{ width: `${step && total ? percentDone(done, total) : 0}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 text-footnote tabular-nums text-muted" role="status" aria-live="polite">
          <p>{stopping ? "Stopping after this one…" : line}</p>
          {step?.folder && !stopping ? <p className="truncate">In {step.folder}</p> : null}
          {left && !stopping ? <p>{left}</p> : null}
        </div>
        {onStop ? (
          <Button onClick={onStop} disabled={stopping}>
            Stop
          </Button>
        ) : null}
      </div>
    </div>
  );
}
