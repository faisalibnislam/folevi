// The import progress bar's numbers (Settings > Import: files, a folder, a ZIP, Notion, Evernote, Apple Notes):
// how far it is and, once there's enough to go on, about how long is left. The Mac's native section does the
// same sums (apps/native-kit/Sources/FoleviMac/Model/ImportProgress.swift); keep the two alike.

/** Pages done before a time estimate shows, and seconds gone by. */
export const ESTIMATE_AFTER_ITEMS = 3;
export const ESTIMATE_AFTER_MS = 5_000;
/** The estimate follows the pace of the last this many pages. */
const WINDOW = 20;

/** Counts pages as they're done and estimates what's left from the recent pace. */
export class ImportClock {
  private readonly marks: { at: number; done: number }[] = [];
  private readonly start: number;
  /** Pages done when the clock started (skipped ones), which say nothing about the pace. */
  private readonly base: number;

  constructor(
    done = 0,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.start = now();
    this.base = done;
    this.marks.push({ at: this.start, done });
  }

  /** Records that `done` pages are done now. */
  step(done: number): void {
    const last = this.marks.at(-1)!;
    if (done <= last.done) return;
    this.marks.push({ at: this.now(), done });
    if (this.marks.length > WINDOW + 1) this.marks.shift();
  }

  /** About how long the rest takes, in ms, or null until there's enough to say (a few pages and a few seconds). */
  remaining(total: number): number | null {
    const last = this.marks.at(-1)!;
    if (last.done >= total) return 0;
    if (last.done - this.base < ESTIMATE_AFTER_ITEMS || this.now() - this.start < ESTIMATE_AFTER_MS) return null;
    const first = this.marks[0]!;
    const pages = last.done - first.done;
    // The time since the last page counts too, so a slow page shows while it's still going.
    const elapsed = this.now() - first.at;
    if (pages <= 0 || elapsed <= 0) return null;
    return Math.round((elapsed / pages) * (total - last.done));
  }
}

/** "About 2 minutes left" and the like, or null with no estimate. */
export function timeLeftText(ms: number | null): string | null {
  if (ms === null) return null;
  const s = ms / 1000;
  if (s < 45) return "Less than a minute left";
  const minutes = Math.round(s / 60);
  if (minutes < 60) return minutes <= 1 ? "About 1 minute left" : `About ${minutes} minutes left`;
  const hours = Math.round(minutes / 60);
  return hours <= 1 ? "About 1 hour left" : `About ${hours} hours left`;
}

/** "Importing 120 of 340 notes" (the count line under the bar). */
export function countText(done: number, total: number, noun: { one: string; many: string }): string {
  const current = Math.min(total, done + 1);
  return `Importing ${current.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} ${total === 1 ? noun.one : noun.many}`;
}

/** How far along, 0 to 100. */
export const percentDone = (done: number, total: number) => (total > 0 ? Math.max(0, Math.min(100, (done / total) * 100)) : 0);
