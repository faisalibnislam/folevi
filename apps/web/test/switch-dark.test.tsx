// The shared Switch in dark mode: off, its thumb is the muted ink, not white (a white thumb was the brightest thing
// on the row, so an off switch read as on beside an on one; 2026-12-03). Light mode keeps a white thumb off and the
// canvas on, on the heading colour's track.
import { describe, expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Switch } from "@/components/ui/Switch";

const thumb = (checked: boolean) => {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(<Switch checked={checked} onChange={() => undefined} label="Allow sign-ups" />);
  const button = host.querySelector('[role="switch"]')!;
  return { track: button.className.split(/\s+/), thumb: button.querySelector("span")!.className.split(/\s+/) };
};

describe("Switch", () => {
  test("off: a white thumb in light mode, the muted ink in dark mode", () => {
    const off = thumb(false);
    expect(off.thumb).toContain("bg-white");
    expect(off.thumb).toContain("dark:bg-muted");
  });

  test("on: the canvas thumb on the heading track, in both modes", () => {
    const on = thumb(true);
    expect(on.track).toContain("bg-heading");
    expect(on.thumb).toContain("bg-canvas");
    expect(on.thumb.some((c) => c.startsWith("dark:"))).toBe(false);
  });
});
