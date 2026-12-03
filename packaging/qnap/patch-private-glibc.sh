#!/usr/bin/env bash
# Point node and convex-backend at the private glibc in runtime/lib (QNAP only; other platforms use the system's).
#   patch-private-glibc.sh --bundle <staged copy of the bundle>
# Sets each binary's ELF interpreter to /usr/local/lib/folevi-rt/ld.so (the QNAP service script links that to
# runtime/lib/ld-linux-*.so.* on every start, since QTS rebuilds / at boot) and its RPATH (DT_RPATH, which beats
# LD_LIBRARY_PATH and the system cache) to $ORIGIN-relative runtime/lib. Unlike running "ld.so --library-path
# node", this keeps process.execPath pointing at node, so node can start child node processes, and every program
# they start through /bin/sh keeps using the NAS's own libraries.
# Needs patchelf 0.19.3 or newer: 0.17.2 to 0.19.2 (Ubuntu 24.04's apt package is 0.18.0) write a Node.js 24
# binary whose program headers overlap, and it dies with SIGSEGV before main. Get it with
# "pip install patchelf==0.19.3.0" (CI pins it by hash: packaging/qnap/patchelf-requirements.txt), or point
# PATCHELF at one. Every patched file is then checked: its layout (check-elf-layout.py) and, when this machine
# has the same CPU, a real run through the private loader.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/../lib/common.sh"
LOG_PREFIX=patch-glibc
bundle=""
INTERP="${FOLEVI_RT_INTERP:-/usr/local/lib/folevi-rt/ld.so}"
PATCHELF="${PATCHELF:-patchelf}"
MIN_PATCHELF=0.19.3
while [ $# -gt 0 ]; do case "$1" in --bundle) bundle="$2"; shift 2 ;; *) die "unknown flag $1" ;; esac; done
lib="$bundle/runtime/lib"
[ -d "$lib" ] || die "$lib is missing; run populate-runtime-lib.sh first"
command -v "$PATCHELF" >/dev/null || die "patchelf not found (pip install patchelf==0.19.3.0)"
have="$("$PATCHELF" --version | awk '{print $2}')"
[ "$(printf '%s\n%s\n' "$MIN_PATCHELF" "$have" | sort -V | head -n 1)" = "$MIN_PATCHELF" ] \
  || die "patchelf $have breaks Node.js 24 (overlapping segments, SIGSEGV); need $MIN_PATCHELF or newer: pip install patchelf==0.19.3.0"
command -v python3 >/dev/null || die "python3 is needed to check the patched files"
loader="$(ls "$lib"/ld-linux-* 2>/dev/null | head -n 1)"
[ -n "$loader" ] || die "no ld-linux-* loader in $lib"

# elf_machine <file>: x86_64, aarch64 or the raw e_machine number.
elf_machine() {
  case "$(od -An -tu2 -j18 -N2 "$1" | tr -d ' ')" in 62) echo x86_64 ;; 183) echo aarch64 ;; *) echo other ;; esac
}

patch_one() {
  local f="$1" rpath="$2" probe="$3"
  if ! head -c 4 "$f" | grep -q 'ELF'; then log "skip $f (not ELF: a fake bundle?)"; return 0; fi
  if ! "$PATCHELF" --print-interpreter "$f" >/dev/null 2>&1; then log "skip $f (static, no interpreter)"; return 0; fi
  "$PATCHELF" --set-interpreter "$INTERP" --force-rpath --set-rpath "$rpath" "$f"
  python3 -I "$HERE/check-elf-layout.py" "$f" || die "patchelf $have damaged $f (see above)"
  # A real run, through the private loader (it reads the patched headers; PT_INTERP's path need not exist here).
  if [ "$(elf_machine "$f")" = "$(uname -m)" ]; then
    "$loader" --library-path "$lib" "$f" "$probe" >/dev/null 2>&1 || die "patched $f does not run ($probe failed)"
    log "patched $f -> interpreter $INTERP, rpath $rpath (layout checked, $probe ran)"
  else
    log "patched $f -> interpreter $INTERP, rpath $rpath (layout checked; other CPU, not run)"
  fi
}
patch_one "$bundle/runtime/node/bin/node" '$ORIGIN/../../lib' --version
patch_one "$bundle/bin/convex-backend" '$ORIGIN/../runtime/lib' --help
