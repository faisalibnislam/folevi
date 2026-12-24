// Where the focus goes on the phone when what had it goes away (a long press's menu, a bar, a row), so a screen reader
// or a keyboard carries on from there instead of from the top of the page.

/** Before a long press opens its menu: the held note takes the focus, so the menu and its dialogs give it back. */
export function focusHeld(e: React.MouseEvent) {
  const held = e.currentTarget as HTMLElement;
  (held.matches("a, button") ? held : held.querySelector<HTMLElement>("a, button"))?.focus({ preventScroll: true });
}

/** The screen itself takes the focus, once the page has been drawn again, if nothing else has it. */
export function focusScreen() {
  requestAnimationFrame(() => {
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    const screens = [...document.querySelectorAll<HTMLElement>("main#main")].filter((m) => !m.closest("[inert], [aria-hidden=true]"));
    screens.at(-1)?.focus({ preventScroll: true });
  });
}
