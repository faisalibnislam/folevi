import { describe, expect, test } from "vitest";
import { visibleFrame } from "@/lib/native/visibleFrame";

// The part of the page that shows over the on-screen keyboard (a phone's browser; lib/native/visibleFrame.ts).
describe("visibleFrame", () => {
  test("the keyboard covering the foot of the page, and the page slid up for it", () => {
    expect(visibleFrame(740, { height: 404, offsetTop: 0, scale: 1 })).toEqual({ top: 0, height: 404 });
    expect(visibleFrame(740, { height: 404, offsetTop: 180.4, scale: 1 })).toEqual({ top: 180, height: 404 });
  });
  test("no keyboard: nothing covered, the address bar moving, or a hardware keyboard's own bar", () => {
    expect(visibleFrame(740, { height: 740, offsetTop: 0, scale: 1 })).toBeNull();
    expect(visibleFrame(740, { height: 680, offsetTop: 0, scale: 1 })).toBeNull();
    expect(visibleFrame(740, { height: 685, offsetTop: 24, scale: 1 })).toBeNull();
  });
  test("a page the person has zoomed into is left alone", () => {
    expect(visibleFrame(740, { height: 370, offsetTop: 90, scale: 2 })).toBeNull();
  });
});
