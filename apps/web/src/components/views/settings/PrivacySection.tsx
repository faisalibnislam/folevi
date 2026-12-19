"use client";

import { useId, useState } from "react";
import { copy } from "@/lib/e2ee/copy";
import { PrivacyPanel } from "@/components/e2ee/PrivacyPanel";
import { Switch } from "@/components/ui/Switch";
import { crashReportsAvailable, crashReportsEnabled, setCrashReportsEnabled } from "@/lib/diagnostics/consent";
import { Card } from "./Card";

/**
 * Settings > Privacy (docs/E2EE_DESIGN.md §10.1): how much of your Personal space Folevi's servers can read,
 * the feature switches, and the ways to unlock. For a Standard account this is the only new screen.
 */
export function PrivacySection() {
  return (
    <>
      <p className="max-w-prose text-subheadline text-muted">{copy.privacy.intro}</p>
      <PrivacyPanel scope={{ kind: "personal" }} />
      {crashReportsAvailable() ? <CrashReportsCard /> : null}
    </>
  );
}

/** "Send crash reports" (lib/diagnostics/consent.ts): on by default, kept in this browser only. */
function CrashReportsCard() {
  const [on, setOn] = useState(crashReportsEnabled);
  const hint = useId();
  return (
    <Card title="Crash reports" description="Kept on this device. The Mac, iPhone and iPad apps have their own switch.">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-body text-ink">Send crash reports</p>
          <p id={hint} className="text-subheadline text-muted">
            When something goes wrong, Folevi sends what broke and where so it can be fixed. Your notes, titles and file names are never sent.
          </p>
        </div>
        <Switch
          checked={on}
          label="Send crash reports"
          describedBy={hint}
          onChange={(next) => {
            setCrashReportsEnabled(next);
            setOn(next);
          }}
        />
      </div>
    </Card>
  );
}
