// Writing in a note at a computer, with real keys, a real mouse and a real input method (the desktop editing audit of
// 2026-12-24): what jsdom can't show. In local mode, on Chromium (project `local`) and on WebKit, the Mac app's and
// Safari's engine (project `mac-webkit`). The rest is test/desktop-editing.test.ts.
//   E2E_LOCAL_BASE_URL=http://localhost:3003 E2E_NO_SERVER=1 \
//     npx playwright test e2e/desktop-editing.spec.ts --project local --project mac-webkit --workers=1
// DESK_SHOTS=<folder> keeps a picture of the right-to-left lines and of the narrow window.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Browser, Page, TestInfo } from "@playwright/test";
import { expect, prepareContext, test } from "./fixtures/localShell";

type Line = [type: string, text: string, attrs?: Record<string, unknown>];
interface NoteEditor {
  state: { doc: { content: { size: number }; childCount: number; child: (i: number) => { nodeSize: number; type: { name: string }; textContent: string; attrs: Record<string, unknown>; content: { size: number } } }; schema: { nodeFromJSON: (j: unknown) => unknown }; selection: { empty: boolean; $from: { index: (d: number) => number; parentOffset: number } }; tr: { replaceWith: (from: number, to: number, nodes: unknown) => unknown } };
  view: { dispatch: (tr: unknown) => void; focus: () => void };
  commands: { setTextSelection: (p: number | { from: number; to: number }) => void };
}

let n = 0;
async function openNote(browser: Browser, info: TestInfo) {
  // (Playwright's desktop Chrome says it is on Windows; the shortcuts are told by the system.)
  const mac = process.platform === "darwin" && browser.browserType().name() === "chromium";
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...(mac ? { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36" } : {}) });
  await prepareContext(context, info, { libraryName: `desk-${Date.now()}-${n++}` });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.goto("/documents");
  await page.getByRole("button", { name: "New note", exact: true }).first().click({ timeout: 120_000 });
  await expect(body(page)).toBeVisible({ timeout: 120_000 });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.waitForTimeout(800);
  return { context, page };
}
const body = (page: Page) => page.getByRole("textbox", { name: "Document body" });

/** The note's lines, with the caret at `offset` in line `at` (its end when negative). Everything after is real keys. */
async function write(page: Page, lines: Line[], at: number, offset: number) {
  await page.evaluate(
    ([lines, at, offset]) => {
      const e = (document.querySelector(".fb-editor") as unknown as { editor: NoteEditor }).editor;
      const nodes = lines.map(([type, text, attrs], i) => e.state.schema.nodeFromJSON({ type, attrs: { id: `01KD${String(Date.now()).slice(-8)}${String(i).padStart(14, "0")}`, depth: 0, ...attrs }, ...(text ? { content: [{ type: "text", text }] } : {}) }));
      e.view.dispatch(e.state.tr.replaceWith(0, e.state.doc.content.size, nodes));
      let pos = 1;
      for (let i = 0; i < at; i++) pos += e.state.doc.child(i).nodeSize;
      const size = e.state.doc.child(at).content.size;
      e.view.focus();
      e.commands.setTextSelection(pos + (offset < 0 ? size + 1 + offset : offset));
    },
    [lines, at, offset] as const,
  );
  await page.waitForTimeout(150);
}
const lines = (page: Page) =>
  page.evaluate(() => {
    const e = (document.querySelector(".fb-editor") as unknown as { editor: NoteEditor }).editor;
    return Array.from({ length: e.state.doc.childCount }, (_, i) => `${e.state.doc.child(i).type.name}:${e.state.doc.child(i).textContent}`);
  });
/** Where the caret is: line and place in it. */
const caret = (page: Page) =>
  page.evaluate(() => {
    const { $from } = (document.querySelector(".fb-editor") as unknown as { editor: NoteEditor }).editor.state.selection;
    return `${$from.index(0)}:${$from.parentOffset}`;
  });
const press = async (page: Page, ...keys: string[]) => {
  for (const k of keys) await page.keyboard.press(k);
};
const onMac = (page: Page) => page.evaluate(() => /Mac/.test(navigator.platform));
async function shot(page: Page, name: string) {
  if (!process.env.DESK_SHOTS) return;
  mkdirSync(process.env.DESK_SHOTS, { recursive: true });
  await page.screenshot({ path: join(process.env.DESK_SHOTS, `${name}.png`) });
}

test.describe("writing at a computer", { tag: ["@local", "@mac"] }, () => {
  test.beforeEach(({ backendMode }) => {
    test.skip(backendMode !== "local", "local mode only");
    test.setTimeout(300_000);
  });

  test("Chinese and Japanese composed at the start of a bullet stays, and the bullet is still said", async ({ browser, browserName }, info) => {
    test.skip(browserName !== "chromium", "only Chromium's protocol can drive an input method");
    const { context, page } = await openNote(browser, info);
    const cdp = await context.newCDPSession(page);
    const compose = async (steps: string[], text: string) => {
      for (const s of steps) {
        await cdp.send("Input.imeSetComposition", { text: s, selectionStart: s.length, selectionEnd: s.length });
        await page.waitForTimeout(60);
      }
      await cdp.send("Input.insertText", { text });
      await page.waitForTimeout(100);
    };
    await write(page, [["paragraph", ""]], 0, 0);
    await page.keyboard.type("- ");
    await compose(["n", "ni", "nihao"], "你好");
    await press(page, "Enter");
    await compose(["k", "か", "かな"], "仮名");
    expect(await lines(page)).toEqual(["bulleted:你好", "bulleted:仮名"]);
    await write(page, [["bulleted", "one"], ["bulleted", "two", { depth: 1 }]], 0, 0);
    await compose(["n", "ni"], "你");
    expect(await lines(page)).toEqual(["bulleted:你one", "bulleted:two"]);
    // What a screen reader is given (the browser's own accessibility tree).
    const { nodes } = (await cdp.send("Accessibility.getFullAXTree")) as { nodes: { ignored?: boolean; role?: { value: string }; name?: { value: string } }[] };
    const said = nodes.filter((x) => !x.ignored && x.role?.value === "StaticText").map((x) => x.name?.value ?? "");
    expect(said.filter((s) => /^Bullet,/.test(s)).map((s) => s.trim())).toEqual(["Bullet,", "Bullet, level 2,"]);
    await context.close();
  });

  test("a composition with a picture, a divider or a table selected writes on a new line after it", async ({ browser, browserName }, info) => {
    test.skip(browserName !== "chromium", "only Chromium's protocol can drive an input method");
    const { context, page } = await openNote(browser, info);
    const cdp = await context.newCDPSession(page);
    for (const block of ["image", "divider", "table"]) {
      for (let i = 0; i < 3; i++) {
        // (A picture with an address: one without a file or an address is no picture, and goes when the note saves.)
        await write(page, [["paragraph", "abc"], [block, "", block === "image" ? { url: new URL("/apple-icon.png", page.url()).href, alt: "" } : {}], ["paragraph", "ghi"]], 0, 3);
        await press(page, "ArrowDown");
        await page.waitForTimeout(200);
        for (const s of ["n", "ni"]) {
          await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", windowsVirtualKeyCode: 229, key: "Process", code: "KeyN" });
          await cdp.send("Input.imeSetComposition", { text: s, selectionStart: s.length, selectionEnd: s.length });
          await page.waitForTimeout(60);
        }
        await cdp.send("Input.insertText", { text: "你" });
        await page.waitForTimeout(250);
        expect(await lines(page)).toEqual(["paragraph:abc", `${block}:`, "paragraph:你", "paragraph:ghi"]);
      }
    }
    await context.close();
  });

  test("the arrows go into columns and out of them, and typing there leaves them whole", async ({ browser }, info) => {
    const { context, page } = await openNote(browser, info);
    const note: Line[] = [["paragraph", "top"], ["columns", ""], ["column", "", { depth: 1 }], ["paragraph", "L1", { depth: 2 }], ["column", "", { depth: 1 }], ["paragraph", "R1", { depth: 2 }], ["paragraph", "bottom"]];
    const whole = (first: string, top = "top") => [`paragraph:${top}`, "columns:", "column:", `paragraph:${first}`, "column:", "paragraph:R1", "paragraph:bottom"];
    for (const key of ["ArrowDown", "ArrowRight"]) {
      await write(page, note, 0, -1);
      await press(page, key);
      await page.keyboard.type("X");
      expect(await lines(page)).toEqual(whole("XL1"));
    }
    for (const key of ["ArrowUp", "ArrowLeft"]) {
      await write(page, note, 3, 0);
      await press(page, key);
      await page.keyboard.type("X");
      expect((await lines(page)).slice(1)).toEqual(whole("L1").slice(1));
      expect((await lines(page))[0]).toContain("X");
    }
    // The note begins with the row: a line can be written above it.
    await write(page, note.slice(1), 2, 0);
    await press(page, "ArrowUp");
    await page.keyboard.type("X");
    expect(await lines(page)).toEqual(["paragraph:X", ...whole("L1").slice(1)]);
    await context.close();
  });

  test("Ctrl+K on a Mac deletes to the end of the line and nothing opens; ⌘K then Escape goes back to the text", async ({ browser }, info) => {
    const { context, page } = await openNote(browser, info);
    test.skip(!(await onMac(page)), "the Mac's own keys");
    const search = page.getByRole("combobox", { name: /Search notes/ });
    await write(page, [["codeBlock", "aa1\nbb2\ncc3"]], 0, 2);
    await press(page, "Control+k");
    await page.waitForTimeout(400);
    await expect(search).toHaveCount(0);
    expect(await lines(page)).toEqual(["codeBlock:aa\nbb2\ncc3"]);
    // Again, right before the line break: the lines join.
    await press(page, "Control+k");
    expect(await lines(page)).toEqual(["codeBlock:aabb2\ncc3"]);
    await write(page, [["paragraph", "one two"], ["paragraph", "three"]], 0, 3);
    await press(page, "Shift+Enter", "ArrowLeft", "ArrowLeft", "Control+k", "Control+k");
    expect(await lines(page)).toEqual(["paragraph:on two", "paragraph:three"]);

    await write(page, [["paragraph", "abc"]], 0, 1);
    await press(page, "Meta+k");
    await expect(search).toBeFocused();
    await press(page, "Escape");
    await page.waitForTimeout(700);
    await page.keyboard.type("Z");
    expect(await lines(page)).toEqual(["paragraph:aZbc"]);
    await context.close();
  });

  test("Escape in the sidebar's Find clears it, then goes back to the text", async ({ browser }, info) => {
    const { context, page } = await openNote(browser, info);
    await write(page, [["paragraph", "abc"]], 0, 1);
    await press(page, (await onMac(page)) ? "Meta+f" : "Control+f");
    const find = page.getByPlaceholder("Text in document");
    await expect(find).toBeFocused();
    await page.keyboard.type("b");
    await press(page, "Escape");
    await expect(find).toHaveValue("");
    await expect(find).toBeFocused();
    await press(page, "Escape");
    await page.waitForTimeout(200);
    await page.keyboard.type("Z");
    expect(await lines(page)).toEqual(["paragraph:aZbc"]);
    await context.close();
  });

  test("moving a line past the note's end selects nothing; ← and → leave an empty to-do; redo keeps its line", async ({ browser }, info) => {
    const { context, page } = await openNote(browser, info);
    await write(page, [["paragraph", "one"], ["paragraph", "last words here"]], 1, 5);
    await press(page, "Alt+Shift+ArrowDown");
    await page.waitForTimeout(150);
    await page.keyboard.type("X");
    expect(await lines(page)).toEqual(["paragraph:one", "paragraph:last Xwords here"]);

    const note: Line[] = [["paragraph", "A"], ["todo", ""], ["toggle", ""], ["paragraph", "Z"]];
    await write(page, note, 1, 0);
    await press(page, "ArrowRight");
    expect(await caret(page)).toBe("2:0");
    await press(page, "ArrowRight");
    expect(await caret(page)).toBe("3:0");
    await press(page, "ArrowLeft", "ArrowLeft", "ArrowLeft");
    expect(await caret(page)).toBe("0:1");

    await write(page, [["bulleted", "a one"], ["bulleted", "b two"], ["paragraph", "c"]], 1, 2);
    await page.waitForTimeout(700);
    const mod = (await onMac(page)) ? "Meta" : "Control";
    await press(page, "Tab", `${mod}+z`, `${mod}+Shift+z`);
    await page.waitForTimeout(150);
    expect(await caret(page)).toBe("1:2");
    await context.close();
  });

  test("the first double click, triple click or drag in a table's cell selects its text", async ({ browser }, info) => {
    const { context, page } = await openNote(browser, info);
    const text = (s: string) => [{ type: "text", text: s }];
    const rows = [[text("Name"), text("Qty")], [text("alpha beta"), text("2")]];
    const cell = page.locator('[aria-label="Row 2, column 1"]').first();
    const selected = () => page.evaluate(() => getSelection()!.toString());
    const fresh = async () => {
      await write(page, [["paragraph", "before"], ["table", "", { rows }], ["paragraph", "after"]], 0, 0);
      await page.waitForTimeout(700);
      return (await cell.boundingBox())!;
    };
    let box = await fresh();
    const y = () => box.y + box.height / 2;
    await page.mouse.click(box.x + 20, y(), { clickCount: 2, delay: 40 });
    await expect.poll(selected).toBe("alpha");
    await page.keyboard.type("X");
    await expect(cell).toHaveText("X beta");
    box = await fresh();
    await page.mouse.click(box.x + 20, y(), { clickCount: 3, delay: 40 });
    await expect.poll(selected).toBe("alpha beta");
    box = await fresh();
    await page.mouse.move(box.x + 11, y());
    await page.mouse.down();
    await page.mouse.move(box.x + 30, y(), { steps: 4 });
    await page.mouse.move(box.x + 200 > box.x + box.width ? box.x + box.width - 4 : box.x + 200, y(), { steps: 6 });
    await page.mouse.up();
    expect(await selected()).toBe("alpha beta");
    // On into the next cell, it is cells that are selected, as before.
    box = await fresh();
    const next = (await page.locator('[aria-label="Row 2, column 2"]').first().boundingBox())!;
    await page.mouse.move(box.x + 11, y());
    await page.mouse.down();
    await page.mouse.move(box.x + 40, y(), { steps: 4 });
    await page.mouse.move(next.x + 20, y(), { steps: 6 });
    await page.mouse.up();
    await expect(page.locator(".fb-cell-selected")).toHaveCount(2);
    // One click still only places the caret.
    box = await fresh();
    await page.mouse.click(box.x + 20, y());
    await page.waitForTimeout(150);
    expect(await selected()).toBe("");
    await context.close();
  });

  test("Arabic lines run from the right, their markers beside them, code and numbers as before", async ({ browser }, info) => {
    const { context, page } = await openNote(browser, info);
    const ar = "أستخدم Folevi كل يوم.";
    const kinds = ["paragraph", "heading", "bulleted", "numbered", "todo", "toggle", "quote", "callout", "codeBlock"];
    const cell = (s: string) => [{ type: "text", text: s }];
    await write(page, [...kinds.map((k): Line => [k, ar]), ["bulleted", ar, { depth: 1 }], ["bulleted", "English line."], ["table", "", { rows: [[cell("اسم."), cell("Name.")], [cell("مرحبا."), cell("2")]] }]], 10, 0);
    await page.getByRole("textbox", { name: "Title" }).fill("عنوان الملاحظة.");
    await page.waitForTimeout(500);
    const drawn = await page.evaluate(() => {
      const note = document.querySelector(".fb-editor")!;
      const right = note.getBoundingClientRect().right;
      const spot = (el: Element, at: number) => {
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const text = walk.nextNode()!;
        const r = document.createRange();
        const i = at < 0 ? text.textContent!.length + at : at;
        r.setStart(text, i);
        r.setEnd(text, i + 1);
        const b = r.getBoundingClientRect();
        return { left: b.left, right: b.right };
      };
      return [...note.children].slice(0, 11).map((line) => {
        const content = line.querySelector(".fb-content") ?? line;
        const marker = line.querySelector(".fb-check, .fb-disclosure, .fb-callout-icon")?.getBoundingClientRect();
        return { kind: (line as HTMLElement).dataset.block ?? line.className, first: spot(content, 0), stop: spot(content, -1), marker: marker ? { left: marker.left, right: marker.right } : null, gap: right - spot(content, 0).right };
      });
    });
    for (const line of drawn.slice(0, 8)) {
      // The first letter is at the right, the full stop at the far left.
      expect(line.first.left, line.kind).toBeGreaterThan(line.stop.right);
      if (line.marker) expect(line.marker.left, `${line.kind}'s marker`).toBeGreaterThanOrEqual(line.first.right - 1);
      expect(line.gap, `${line.kind} starts at the right`).toBeLessThan(90);
    }
    // Code is left to right, its first letter at the left edge; so is an English line.
    expect(drawn[8]!.gap).toBeGreaterThan(300);
    expect(drawn[10]!.first.left).toBeLessThan(drawn[10]!.stop.left);
    // A nested line is a step further in, from the right.
    expect(drawn[9]!.gap).toBeGreaterThan(drawn[2]!.gap + 15);
    // A cell by its own letters.
    const cells = await page.evaluate(() =>
      [...document.querySelectorAll(".fb-editor .fb-cell")].map((c) => {
        const r = document.createRange();
        r.selectNodeContents(c);
        const a = c.getBoundingClientRect();
        const b = r.getBoundingClientRect();
        return b.left - a.left < a.right - b.right ? "left" : "right";
      }),
    );
    expect(cells.slice(0, 3)).toEqual(["right", "left", "right"]);
    await expect(page.getByRole("textbox", { name: "Title" })).toHaveCSS("direction", "rtl");
    await shot(page, `rtl-${info.project.name}`);
    // The keys follow: typing goes on at the end of the line.
    await write(page, [["bulleted", "مرحبا"]], 0, -1);
    await page.keyboard.type(" x");
    expect(await lines(page)).toEqual(["bulleted:مرحبا x"]);
    await context.close();
  });

  test("in a narrow window the formatting toolbar is by the text, not over the note's tools", async ({ browser }, info) => {
    const { context, page } = await openNote(browser, info);
    await page.setViewportSize({ width: 640, height: 430 });
    await page.waitForTimeout(800);
    await write(page, [["paragraph", "word at the top"]], 0, 0);
    for (let i = 0; i < 4; i++) await press(page, "Shift+ArrowRight");
    const bar = page.getByRole("toolbar", { name: "Text formatting" });
    await expect(bar).toBeVisible();
    await page.waitForTimeout(300);
    const box = (await bar.boundingBox())!;
    const line = (await body(page).locator("p").first().boundingBox())!;
    expect(Math.min(Math.abs(line.y - (box.y + box.height)), Math.abs(box.y - (line.y + line.height)))).toBeLessThan(24);
    await shot(page, `narrow-${info.project.name}`);
    await context.close();
  });
});
