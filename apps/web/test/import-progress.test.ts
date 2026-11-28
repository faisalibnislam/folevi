// The import progress bar's numbers (lib/import/progress.ts): the count line, how far, and the time estimate
// (shown once a few pages are done, from the recent pace). The Mac's ImportProgress.swift does the same sums.
import { describe, expect, it } from "vitest";
import { ImportClock, countText, percentDone, timeLeftText } from "@/lib/import/progress";

describe("import progress", () => {
  it("says how many of how many", () => {
    expect(countText(119, 340, { one: "note", many: "notes" })).toBe("Importing 120 of 340 notes");
    expect(countText(0, 1, { one: "note", many: "notes" })).toBe("Importing 1 of 1 note");
    expect(countText(340, 340, { one: "page", many: "pages" })).toBe("Importing 340 of 340 pages");
    expect(countText(1199, 2400, { one: "page", many: "pages" })).toBe("Importing 1,200 of 2,400 pages");
  });

  it("is a percentage between 0 and 100", () => {
    expect(percentDone(0, 0)).toBe(0);
    expect(percentDone(17, 34)).toBe(50);
    expect(percentDone(50, 34)).toBe(100);
  });

  it("estimates only once there's enough to go on, then from the pace", () => {
    let now = 0;
    const clock = new ImportClock(0, () => now);
    now = 1000;
    clock.step(1);
    expect(clock.remaining(100)).toBeNull(); // one page, one second
    now = 2000;
    clock.step(2);
    now = 3000;
    clock.step(3);
    expect(clock.remaining(100)).toBeNull(); // three pages, but only three seconds
    now = 6000;
    clock.step(6);
    // A page a second: 94 left.
    expect(clock.remaining(100)).toBe(94_000);
    expect(timeLeftText(clock.remaining(100))).toBe("About 2 minutes left");
    clock.step(100);
    expect(clock.remaining(100)).toBe(0);
  });

  it("follows the recent pace, and pages skipped before the start don't count", () => {
    let now = 0;
    const clock = new ImportClock(200, () => now);
    for (let i = 1; i <= 40; i++) {
      now += i <= 20 ? 10_000 : 1000; // slow at first, then a page a second
      clock.step(200 + i);
    }
    // The last 20 pages took 20 seconds: 60 left is about a minute, not the slow start's pace.
    expect(clock.remaining(300)).toBe(60_000);
    expect(new ImportClock(200, () => 0).remaining(300)).toBeNull();
  });

  it("words the estimate", () => {
    expect(timeLeftText(null)).toBeNull();
    expect(timeLeftText(10_000)).toBe("Less than a minute left");
    expect(timeLeftText(60_000)).toBe("About 1 minute left");
    expect(timeLeftText(150_000)).toBe("About 3 minutes left");
    expect(timeLeftText(59 * 60_000)).toBe("About 59 minutes left");
    expect(timeLeftText(70 * 60_000)).toBe("About 1 hour left");
    expect(timeLeftText(3 * 3_600_000)).toBe("About 3 hours left");
  });
});
