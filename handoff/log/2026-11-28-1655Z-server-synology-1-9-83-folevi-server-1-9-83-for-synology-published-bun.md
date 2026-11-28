# Folevi Server 1.9.83 for Synology published; bundle no longer copies public twice

- Date: 2026-11-28 16:55 UTC
- Area: server
- Branch: claude/server-synology-1.9.83

**Why it was too big:** `server/bundle/build-bundle.sh` copied `apps/web/public` with `cp -a dir dest` into a
`public/` that already existed, so every 1.9.83 bundle carries a byte-identical second copy at
`web/apps/web/public/public` (about 95 MB unpacked). The Synology .spk files were 306 and 309 MiB, over Wrangler's
300 MiB upload limit. The owner chose "b, make them smaller" (asked in the coordinator session, 2026-11-28).

**Done:** took the same 1.9.83 bundles from run 46154951417, checked the nested copy was identical (`diff -rq`),
removed it, and rebuilt only the Synology packages with `packaging/build-all.sh --only synology` from dda39bef in the
`folevi-linux` VM. Sizes: armv8 243,896,320 bytes (233 MiB, was 306), x86_64 247,080,960 bytes (236 MiB, was 309).
Same version (1.9.83-0001). Compared with the CI packages: the only content difference is the removed
`public/public`; INFO differs only in extractsize, checksum and create_time; scripts, conf, wizard, icons identical.
The armv8 package's server booted fresh in the VM (spare port, Connect at a dead address): folevi.json 200 with
version 1.9.83, and `/favicon.ico`, `/icon.svg`, `/spelling/hi.dic` served 200.

**Published** (owner's OK for the 1.9.83 server files): both .spk to R2 `folevi-updates/server/1.9.83/`; each
downloaded through folevi.com matches the local SHA-256. `server/latest.json` now lists 6 files (the two .spk with
their new sha256 and size, plus the four Linux files unchanged); the hosted copy is byte-identical to the local one,
and https://folevi.com/server links both .spk. Files: `~/FoleviServerTest/release-1.9.83/synology-small/`.

**Fixed for next time:** build-bundle.sh now copies the folder's contents (`cp -a "$WEB_PUBLIC/." public/`). The
published 1.9.83 .deb and .rpm still carry the duplicate (harmless, just bigger); the next release drops it. The
fake-bundle packaging test does not run on macOS (needs nfpm and Linux tools); CI runs it.
