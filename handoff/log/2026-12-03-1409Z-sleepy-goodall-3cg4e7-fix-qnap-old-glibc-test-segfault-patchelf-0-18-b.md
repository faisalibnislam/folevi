# Fix QNAP old-glibc test segfault: patchelf 0.18 broke node

- Date: 2026-12-03 14:09 UTC
- Area: server
- Branch: claude/sleepy-goodall-3cg4e7

## Root cause

CI logs (Server packages runs 46154951417 and 46142915794, jobs "QNAP package", both chips): the loader form
worked (`v24.22.3`, convex-backend usage), then the PATCHED node crashed on the Ubuntu 24.04 runner itself, in
the test's first host check (`test-private-glibc.sh` line 55, exit 139). No old image ever ran.

The QNAP job installed patchelf from apt: 0.18.0 on Ubuntu 24.04. Node.js 24's binary is non-PIE and its first
segment holds the ELF header; patchelf 0.17.2, 0.18.0, 0.19.1 and 0.19.2 add a first `PT_LOAD` that overlaps the
next one (`0x3fe000-0x733538` over `0x400334`), so the loader maps stale file bytes over the relocated `.dynamic`
and node dies before `main`, on any glibc and with either loader. convex-backend (PIE) survives all versions.
patchelf 0.19.3 lays node out correctly. Reproduced locally with each PyPI patchelf version.

Second bug, folevid: `Bundle.patched` compared the raw `PT_INTERP` (`/usr/local/lib/folevi-rt/ld.so`, a link
outside the bundle), so on QNAP it never saw node as patched and would have run it through the explicit loader
plus the node shim, where `process.execPath` is the loader.

## What changed

- `packaging/qnap/patch-private-glibc.sh`: requires patchelf 0.19.3+ (`PATCHELF` overrides the binary), then for
  each patched file runs `check-elf-layout.py` and, when the host CPU matches, the file through the private loader
  (`node --version`, `convex-backend --help`). A bad patch now stops the build, not the test.
- `packaging/qnap/check-elf-layout.py` (new, stdlib): overlapping `PT_LOAD`s, offset/address congruence, and
  `PT_INTERP`/`PT_DYNAMIC` mapped from their own bytes. No false positives over /usr/bin and /usr/lib here.
- `packaging/qnap/patchelf-requirements.txt` (new) and `server-packages.yml` QNAP job: patchelf 0.19.3.0 from PyPI
  with both wheel hashes, in a venv; apt's patchelf dropped from that job only (the Packages job is unchanged).
- `packaging/test/test-private-glibc.sh`: also `convex-backend --version` and a node script that starts child node
  through `process.execPath` and by name through `PATH`/`/bin/sh` (host patched form and old system).
- folevid `bundle.go`: `patched` follows links; `TestPatchedRunsDirectly` covers the QNAP link (missing and set).
- `packaging/qnap/README.md`, `build.sh` header: the patchelf requirement and why.

## Checked

- Real x86_64 binaries (Node 24.22.3, Convex `precompiled-2026-11-24-f1ff8e5`, runtime/lib from jammy-updates):
  `test-private-glibc.sh` passed, host checks and the ubuntu-base 16.04 chroot (glibc 2.23), including the child
  node checks. With patchelf 0.18.0 the patch step now stops with a clear error.
- `packaging/test/build-all-fake.sh`: 231 passed, 0 failed.
- `server/folevid`: `go vet ./...` and `go test ./...` pass.

## Left

- Re-run the Server packages workflow (owner's OK): aarch64 and `centos:7` were not run here (no Docker, no arm).
- Real QNAP hardware: the `/usr/local/lib/folevi-rt` link from `folevi.sh`, QTS's BusyBox `/bin/sh` for node's
  children, and NSS modules from `/etc/nsswitch.conf` beyond files/dns (the private glibc 2.35 may try the NAS's
  2.21 `libnss_*`, which should fail to load, not crash) are unverified.
