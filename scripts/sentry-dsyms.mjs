#!/usr/bin/env node
// Uploads a release's debug symbols (the archive's dSYMs) to Sentry, so crash reports from Folevi for Mac and Folevi
// for iPhone and iPad show symbolicated stacks. Used by apps/mac/scripts/publish.mjs and apps/ios/scripts/release.mjs.
//
// Runs only when SENTRY_AUTH_TOKEN is set in the environment (sentry-cli reads it from there; it is never read,
// printed or passed on the command line here) and sentry-cli is installed (`brew install getsentry/tools/sentry-cli`).
// Otherwise it prints one line and the release goes on. A failed upload never fails a release.
//
//   node scripts/sentry-dsyms.mjs <folevi-mac|folevi-ios> <dSYMs folder or .xcarchive>
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SENTRY_ORG = "faisal-islam";

/** Uploads the dSYMs under `path` (a dSYMs folder, or an .xcarchive whose dSYMs folder is used) to `project`. */
export function uploadDsyms(project, path) {
  if (!process.env.SENTRY_AUTH_TOKEN) {
    console.log(`Sentry: SENTRY_AUTH_TOKEN isn't set, so the ${project} dSYMs weren't uploaded (skipped).`);
    return false;
  }
  const cli = spawnSync("sentry-cli", ["--version"], { encoding: "utf8" });
  if (cli.error || cli.status !== 0) {
    console.log(`Sentry: sentry-cli isn't installed, so the ${project} dSYMs weren't uploaded (skipped).`);
    return false;
  }
  const dsyms = path.endsWith(".xcarchive") ? join(path, "dSYMs") : path;
  if (!existsSync(dsyms)) {
    console.log(`Sentry: no dSYMs at ${dsyms}, nothing uploaded (skipped).`);
    return false;
  }
  console.log(`Sentry: uploading the dSYMs in ${dsyms} to ${SENTRY_ORG}/${project}`);
  const up = spawnSync("sentry-cli", ["debug-files", "upload", "--org", SENTRY_ORG, "--project", project, dsyms], { stdio: "inherit" });
  if (up.status !== 0) {
    console.warn(`Sentry: the dSYM upload failed (exit ${up.status ?? up.signal}); the release goes on. Upload later with: node scripts/sentry-dsyms.mjs ${project} "${dsyms}"`);
    return false;
  }
  return true;
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  const [project, path] = process.argv.slice(2);
  if (!["folevi-mac", "folevi-ios"].includes(project) || !path) {
    console.error("Usage: node scripts/sentry-dsyms.mjs <folevi-mac|folevi-ios> <dSYMs folder or .xcarchive>");
    process.exit(2);
  }
  uploadDsyms(project, resolve(path));
}
