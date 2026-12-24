#!/usr/bin/env node
// Keeps the Debug app open on the scratch library (screens.mjs) for trying it by hand or from tools, holding the
// one-app-at-a-time lock, until apps/mac/build/run/hold.stop exists or --minutes (10) pass:
//   node apps/mac/scripts/hold.mjs [--minutes 10] [--demo] [--size 1280x820] [--scheme light|dark]
import { existsSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { command, launch } from "./mac.mjs";

const run = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "build", "run");
const arg = (name, fallback) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback);
const demo = process.argv.includes("--demo");
const dir = join(run, demo ? "tour-demo" : "screens");
const stop = join(run, "hold.stop");
rmSync(stop, { force: true });
await launch({ dir, env: demo ? { FOLEVI_FRAME_DEMO: "1" } : { FOLEVI_TEST_FOLDER: join(run, "screens-library"), FOLEVI_FAKE_AI: "1" } });
const [width, height] = arg("--size", "1280x820").split("x").map(Number);
await sleep(2500);
await command(dir, { cmd: "resize", width, height });
await command(dir, { cmd: "appearance", value: arg("--scheme", "light") });
console.log("open");
const until = Date.now() + Number(arg("--minutes", "10")) * 60_000;
while (!existsSync(stop) && Date.now() < until) await sleep(500);
rmSync(stop, { force: true });
await command(dir, { cmd: "quit" }).catch(() => undefined);
console.log("closed");
process.exit(0);
