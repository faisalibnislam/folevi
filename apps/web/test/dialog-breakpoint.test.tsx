// A Dialog open while the window crosses the phone breakpoint (lib/platform.ts: width decides) swaps its <dialog>
// for the phone's Sheet and back. The <dialog> mounted on the way back was never shown: `open` stayed true, the
// dialog was gone, and its button did nothing until a reload (the admin panel's Connect your apps, 2026-12-03).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, useState, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no modal dialogs.
Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  },
  close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  },
});

// The window's width, as the phone layout reads it.
const phone = { on: false, listeners: new Set<() => void>() };
function setPhone(on: boolean) {
  phone.on = on;
  for (const l of phone.listeners) l();
}
vi.mock("@/lib/iphone", async (importActual) => {
  const real = await importActual<typeof import("@/lib/iphone")>();
  return {
    ...real,
    useIphoneApp: () =>
      useSyncExternalStore(
        (l) => {
          phone.listeners.add(l);
          return () => phone.listeners.delete(l);
        },
        () => phone.on,
      ),
  };
});
// The phone's sheet, drawn plainly (its springs aren't what's tested here).
vi.mock("@/components/iphone/Sheet", () => ({
  Sheet: ({ open, onClose, title }: { open: boolean; onClose: () => void; title: string }) =>
    open ? (
      <div data-testid="sheet">
        {title}
        <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>
          Close sheet
        </button>
      </div>
    ) : null,
}));

const { Dialog } = await import("@/components/ui/Dialog");

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="ui-btn ui-btn-secondary" data-testid="opener" onClick={() => setOpen(true)}>
        Connect your apps
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Connect your apps">
        <p>Body</p>
      </Dialog>
    </>
  );
}

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  phone.on = false;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<Harness />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const dialog = () => host.querySelector("dialog");
const sheet = () => host.querySelector('[data-testid="sheet"]');
const click = (el: Element | null) => act(() => (el as HTMLElement).click());

describe("Dialog across the phone breakpoint", () => {
  test("stays open on the way to the phone layout and back", () => {
    click(host.querySelector('[data-testid="opener"]'));
    expect(dialog()?.open).toBe(true);
    expect(dialog()?.textContent).toContain("Body");

    act(() => setPhone(true));
    expect(dialog()).toBeNull();
    expect(sheet()).not.toBeNull();

    act(() => setPhone(false));
    expect(sheet()).toBeNull();
    expect(dialog()?.open).toBe(true);
    expect(dialog()?.textContent).toContain("Body");
  });

  test("closes cleanly after the swap and opens again from its button", () => {
    click(host.querySelector('[data-testid="opener"]'));
    act(() => setPhone(true));
    act(() => setPhone(false));
    click(host.querySelector('dialog button[aria-label="Close"]'));
    expect(dialog()?.open).toBe(false);

    click(host.querySelector('[data-testid="opener"]'));
    expect(dialog()?.open).toBe(true);
  });

  test("opened on the phone, it shows as a dialog once the window is wide", () => {
    act(() => setPhone(true));
    click(host.querySelector('[data-testid="opener"]'));
    expect(sheet()).not.toBeNull();

    act(() => setPhone(false));
    expect(dialog()?.open).toBe(true);
    click(host.querySelector('dialog button[aria-label="Close"]'));
    act(() => setPhone(true));
    expect(sheet()).toBeNull();
    click(host.querySelector('[data-testid="opener"]'));
    expect(sheet()).not.toBeNull();
  });
});
