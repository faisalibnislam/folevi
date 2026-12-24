#!/usr/bin/env node
// Every screen, panel, dialog, menu and Settings section of the native frame, as real window captures to look at:
//
//   node apps/mac/scripts/tour.mjs [--only home,settings] [--scheme light|dark|both] [--size 1280x820] [--out DIR] [--demo] [--keep]
//
// Runs the Debug app on the scratch library screens.mjs --fresh makes (apps/mac/build/run/screens), or with --demo on
// the demo engine (an account with workspaces, sharing and notifications). A step is a name and what opens it; the
// pictures are <out>/<name>-<scheme>.png, and -w2, -w3 for a second window (a popover, a sheet, Settings).
// --keep leaves the app open on its last step.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { command, evaluate, launch, waitFor } from "./mac.mjs";
import { lookShot } from "./look.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const MAC = resolve(here, "..");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const demo = process.argv.includes("--demo");
const keep = process.argv.includes("--keep");
const web = process.argv.includes("--web"); // the same screens as the web app draws them, to compare (links only)
const [width, height] = arg("--size", "1280x820").split("x").map(Number);
const only = arg("--only")?.split(",");
const schemes = { light: ["light"], dark: ["dark"], both: ["light", "dark"] }[arg("--scheme", "light")];
const dir = join(MAC, "build", "run", demo ? "tour-demo" : "screens");
const library = join(MAC, "build", "run", "screens-library");
const out = resolve(arg("--out", join(MAC, "screens-report", demo ? "tour-demo" : web ? "tour-web" : "tour")));
const PIN = "246813"; // screens.mjs's fixture Vault

const cmd = async (request) => {
  const r = await command(dir, request, 60_000);
  if (r?.error) throw new Error(`${request.cmd}: ${r.error}`);
  return r?.value ?? r;
};
const nav = (o) => cmd({ cmd: "eonNav", ...o });
const engine = (kind, name, args = {}) =>
  evaluate(dir, `const r = JSON.parse(await window.__foleviEngine.handle({ v: 1, id: "tour" + Math.random(), kind: ${JSON.stringify(kind)}, place: window.__foleviNativeChrome.place, name: ${JSON.stringify(name)}, args: ${JSON.stringify(args)} })); if (r.error) throw new Error(JSON.stringify(r.error)); return r.value ?? r.result ?? null;`);
const post = (name, value) => cmd({ cmd: "post", name, value });
const inspector = (tab) => cmd({ cmd: "inspector", do: "open", tab });
const settings = (section) => ({ path: "/documents", run: () => nav({ settings: true, section }), after: () => nav({ closeSettings: true }), settle: 900 });
const modal = (name, path = "/documents", extra = {}) => ({ path, run: () => nav({ modal: name, ...extra }), after: () => nav({ modal: "dismiss" }), settle: 700 });
const vault = async (open) => {
  const s = await engine("query", "vault.summary");
  if (open && s?.state === "locked") await engine("command", "vault.unlock", { vaultId: s.vaultId, passcode: PIN });
  if (!open && s?.state === "open") await engine("command", "vault.lock", { vaultId: s.vaultId });
};

/** More notes than the fixture's six: long names, tags, styles, enough rows to scroll. Made once. */
async function richer() {
  const mark = join(dir, "tour.json");
  if (existsSync(mark)) return JSON.parse(readFileSync(mark, "utf8"));
  const fx = JSON.parse(readFileSync(join(dir, "fixture.json"), "utf8"));
  const texts = [
    ["A very long note title that keeps going past the edge of a card, a row, a tab and the sidebar\nIt has a long first line as well, so the preview wraps over several lines in every layout that shows it. #research #planning", fx.folders.work],
    ["Interview questions\nWhat did you try last week?\nWhat got in the way?\nWho else should I ask? #research", fx.folders.work],
    ["ঢাকা ভ্রমণ পরিকল্পনা\nপুরান ঢাকা, লালবাগ কেল্লা আর বুড়িগঙ্গা নদীর ধারে সন্ধ্যা। #travel", fx.folders.travel],
    ["Apartment repairs\nKitchen tap\nBalcony door\nPaint the hall #home", null],
    ["Launch checklist\nScreenshots\nRelease notes\nEmail to the list #planning", fx.folders.work],
    ["Gift ideas\nA good knife, a scarf, concert tickets. #home", null],
    ["Budget 2027\nRent, travel, savings. Look at the numbers again in January. #planning", fx.folders.work],
    ["Osaka food list\nTakoyaki in Dotonbori, okonomiyaki at Mizuno, kushikatsu in Shinsekai. #travel", fx.folders.japan],
    ["Book notes: Piranesi\nThe House has many halls. The Beauty of the House is immeasurable; its Kindness infinite.", null],
    ["Garden\nTomatoes, basil, mint. Water every two days. #home", null],
  ];
  const ids = [];
  for (const [text, folderId] of texts) {
    const r = await engine("command", "note.create", { text, open: false, ...(folderId ? { folderId } : {}) });
    ids.push(r.id);
  }
  await engine("command", "note.theme.set", { id: ids[1], theme: "plain" }).catch(() => undefined);
  await engine("command", "note.star", { ids: [ids[0]], starred: true });
  const res = { ids };
  writeFileSync(mark, JSON.stringify(res));
  return res;
}

function steps(fx, more) {
  const note = demo ? "/d/demo-note" : `/d/${fx.notes[0]}`;
  const long = demo ? note : `/d/${more.ids[0]}`;
  const guide = demo ? note : `/d/${fx.guide ?? fx.notes[0]}`;
  const list = {
    home: { path: "/documents" },
    "home-scrolled": { path: "/documents", scroll: 700 },
    notes: { path: "/notes" },
    drafts: { path: "/drafts" },
    starred: { path: "/starred" },
    folders: { path: "/folders" },
    folder: { path: demo ? "/folders" : `/folders/${fx.folders.travel}` },
    "folder-work": { path: demo ? "/folders" : `/folders/${fx.folders.work}` },
    tags: { path: "/tags" },
    templates: { path: "/templates" },
    archive: { path: "/archive" },
    trash: { path: "/trash" },
    "tasks-inbox": { path: "/tasks/inbox" },
    "tasks-today": { path: "/tasks/today" },
    "tasks-upcoming": { path: "/tasks/upcoming" },
    "tasks-all": { path: "/tasks/all" },
    "tasks-completed": { path: "/tasks/completed" },
    "task-quick": { path: "/tasks/today", run: () => post("folevi.planner.show", "quick"), after: () => nav({ modal: "dismiss" }) },
    "task-edit": { path: "/tasks/all", run: () => post("folevi.planner.show", "edit"), after: () => nav({ modal: "dismiss" }) },
    "task-move": { path: "/tasks/all", run: () => post("folevi.planner.show", "move"), after: () => nav({ modal: "dismiss" }) },
    "calendar-month": { path: "/calendar", run: () => post("folevi.calendar.layout", "month") },
    "calendar-week": { path: "/calendar", run: () => post("folevi.calendar.layout", "week") },
    "calendar-agenda": { path: "/calendar", run: () => post("folevi.calendar.layout", "agenda") },
    ai: { path: "/ai" },
    "ai-chat": fx?.chat ? { path: `/ai/${fx.chat}` } : null,
    "ask-ai": { path: "/documents", run: () => cmd({ cmd: "menu", action: "run", item: "go.ask-ai" }), after: () => cmd({ cmd: "menu", action: "run", item: "go.ask-ai" }), settle: 1200 },
    dna: { path: "/graph", settle: 1800 },
    review: { path: "/review" },
    shared: { path: "/shared" },
    changes: { path: "/changes" },
    help: { path: "/help" },
    note: { path: note, settle: 1500 },
    "note-long": { path: long, settle: 1200 },
    "note-guide": { path: guide, settle: 1200 },
    ...Object.fromEntries(["style", "format", "insert", "ai", "related", "info"].map((t) => [`inspector-${t}`, { path: note, run: () => inspector(t), after: () => cmd({ cmd: "inspector", do: "close" }), settle: 900 }])),
    "note-focus": { path: note, run: () => nav({ focusMode: true }), after: () => nav({ focusMode: false }), settle: 900 },
    ...(demo
      ? {}
      : {
          "vault-locked": { path: "/vault", run: () => vault(false), settle: 900 },
          "vault-files": { path: "/vault", run: () => vault(true), settle: 1200 },
          "vault-passwords": { path: "/vault/passwords", run: () => vault(true).then(() => post("folevi.vault.passwords", "none")), settle: 900 },
          "vault-item": { path: "/vault/passwords", run: () => vault(true).then(() => post("folevi.vault.passwords", "first")), settle: 900 },
          "vault-add": { path: "/vault/passwords", run: () => vault(true).then(() => post("folevi.vault.passwords", "add")), after: () => post("folevi.vault.passwords", "none"), settle: 900 },
          "vault-health": { path: "/vault/health", run: () => vault(true), settle: 900 },
          "vault-trash": { path: "/vault/trash", run: () => vault(true), settle: 900 },
          "vault-settings": { path: "/vault/settings", run: () => vault(true), settle: 900 },
        }),
    columns: { path: "/notes", run: () => nav({ columns: true }), after: () => nav({ columns: false }), settle: 1200 },
    "columns-note": { path: "/notes", run: async () => { await nav({ columns: true }); await sleep(500); await nav({ path: note }); }, after: () => nav({ columns: false }), settle: 1500 },
    overview: { path: "/documents", run: () => nav({ overview: true }), after: () => nav({ overview: false }), settle: 1000 },
    palette: modal("palette"),
    "palette-query": modal("palette", "/documents", { query: "kyoto" }),
    account: modal("account"),
    notifications: modal("notifications"),
    sync: modal("sync"),
    "sidebar-menu": modal("sidebarMenu"),
    "new-folder": modal("newFolder"),
    "move-folder": modal("moveFolder"),
    "folder-color": modal("folderColor"),
    "move-notes": modal("moveNotesSheet"),
    ...Object.fromEntries(
      (demo
        ? ["desktop", "writing", "account", "appearance", "notifications", "ai", "security", "privacy", "devices", "sync", "connected", "data", "about", "workspace", "members", "billing"]
        : ["desktop", "writing", "appearance", "library", "ai", "data", "about"]
      ).map((s) => [`settings-${s}`, settings(s)]),
    ),
  };
  return Object.entries(list).filter(([k, v]) => v && (!only || only.some((o) => k === o || (o.endsWith("*") && k.startsWith(o.slice(0, -1))))));
}

try {
  process.kill(JSON.parse(readFileSync(join(dir, "Debug", "app.json"), "utf8")).pid, "SIGTERM");
  await sleep(1200);
} catch {
  // Not running.
}
if (!demo && !existsSync(join(dir, "fixture.json"))) throw new Error("no scratch library yet: run screens.mjs --look --fresh --only home first");
mkdirSync(out, { recursive: true });
if (!only) for (const s of schemes) rmSync(join(out, s), { recursive: true, force: true });
await launch({ dir, env: demo ? { FOLEVI_FRAME_DEMO: "1" } : { FOLEVI_TEST_FOLDER: library, FOLEVI_FAKE_AI: "1", ...(web ? { FOLEVI_WEB_FRAME: "1" } : {}) } });
if (web) await waitFor(dir, `return document.readyState === "complete" && !!document.querySelector("nav")`, 90_000);
else if (!demo) await waitFor(dir, `return !!window.__foleviEngine`, 90_000);
await sleep(2500);
const fx = demo ? null : JSON.parse(readFileSync(join(dir, "fixture.json"), "utf8"));
const more = demo ? null : web ? JSON.parse(readFileSync(join(dir, "tour.json"), "utf8")) : await richer();
let failed = 0;
for (const scheme of schemes) {
  await cmd({ cmd: "appearance", value: scheme });
  for (const [name, s] of steps(fx, more)) {
    try {
      await cmd({ cmd: "resize", width: s.width ?? width, height });
      if (web) {
        if (s.run) continue;
        await cmd({ cmd: "open", url: `folevi-dev:/${s.path}` });
        await sleep(1200);
      } else {
        await nav({ path: s.path });
        await sleep(500);
        if (s.run) await s.run();
      }
      await sleep(s.settle ?? 700);
      await lookShot(dir, join(out, `${name}-${scheme}.png`));
      if (s.after && !(keep && only?.length === 1)) await s.after();
      await sleep(200);
    } catch (e) {
      failed++;
      console.error(`${name}-${scheme}: ${e.message}`);
      await s.after?.().catch(() => undefined);
    }
  }
}
if (!keep) await command(dir, { cmd: "quit" }).catch(() => undefined);
console.log(`pictures: ${out}${failed ? ` (${failed} steps failed)` : ""}`);
process.exit(failed ? 1 : 0);
