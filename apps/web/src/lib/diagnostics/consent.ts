// "Send crash reports" (Settings > Privacy): on unless the person turns it off, kept per device in this browser
// (the Mac and iPhone apps keep their own switch, UserDefaults `folevi.crashReports`). Read on every event, so
// turning it off stops reports at once, without a reload.

const KEY = "folevi.crashReports";
/** The switch changed in this window (a running client stops, or goes on). */
export const CRASH_REPORTS_EVENT = "folevi:crash-reports";

/** Whether this build reports at all: Folevi Cloud's web app with a project set, never a self-hosted server or
 * the shell the native apps carry (they report through their own SDK). */
export function crashReportsAvailable(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN) && process.env.NEXT_PUBLIC_FOLEVI_EDITION !== "server" && process.env.NEXT_PUBLIC_FOLEVI_SHELL !== "1";
}

export function crashReportsEnabled(): boolean {
  try {
    return globalThis.localStorage?.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setCrashReportsEnabled(on: boolean): void {
  try {
    if (on) globalThis.localStorage?.removeItem(KEY);
    else globalThis.localStorage?.setItem(KEY, "off");
  } catch {
    // Storage blocked: the switch can't be kept, and reports go on as the default says.
  }
  globalThis.window?.dispatchEvent(new Event(CRASH_REPORTS_EVENT));
}
