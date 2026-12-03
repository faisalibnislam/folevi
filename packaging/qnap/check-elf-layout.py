#!/usr/bin/env python3
"""Check that patchelf left a loadable ELF program: no two PT_LOAD segments overlap in memory, each PT_LOAD
keeps p_offset and p_vaddr congruent modulo 4 KiB, and PT_INTERP and PT_DYNAMIC are mapped from their own file
bytes by exactly one PT_LOAD.
  check-elf-layout.py <file>...
Why: patchelf 0.17.2 to 0.19.2 rewrite Node.js 24's headers (a non-PIE executable whose first segment holds the
ELF header) into a new first PT_LOAD that overlaps the next one, so the loader maps stale bytes over the moved
.dynamic and node dies with SIGSEGV before main (the Server packages workflow's exit 139). The file still looks
fine to readelf and to "patchelf --print-interpreter", so check the layout itself. Standard library only."""
import struct
import sys

PT_LOAD, PT_DYNAMIC, PT_INTERP = 1, 2, 3
PAGE = 4096


def check(path):
    with open(path, "rb") as f:
        ident = f.read(16)
        if ident[:4] != b"\x7fELF":
            return []  # not ELF (a fake bundle's shell placeholder): nothing to check
        cls, data = ident[4], ident[5]
        end = "<" if data == 1 else ">"
        if cls == 2:
            hdr = struct.unpack(end + "HHIQQQIHHHHHH", f.read(48))
            phoff, phentsize, phnum = hdr[4], hdr[8], hdr[9]
            fmt, names = end + "IIQQQQQQ", ("type", "flags", "offset", "vaddr", "paddr", "filesz", "memsz", "align")
        else:
            hdr = struct.unpack(end + "HHIIIIIHHHHHH", f.read(36))
            phoff, phentsize, phnum = hdr[4], hdr[8], hdr[9]
            fmt, names = end + "IIIIIIII", ("type", "offset", "vaddr", "paddr", "filesz", "memsz", "flags", "align")
        phdrs = []
        for i in range(phnum):
            f.seek(phoff + i * phentsize)
            phdrs.append(dict(zip(names, struct.unpack(fmt, f.read(struct.calcsize(fmt))))))
    errors = []
    loads = sorted((p for p in phdrs if p["type"] == PT_LOAD), key=lambda p: p["vaddr"])
    for p in loads:
        if p["offset"] % PAGE != p["vaddr"] % PAGE:
            errors.append(f"PT_LOAD at 0x{p['vaddr']:x}: offset 0x{p['offset']:x} not congruent to its address")
    for a, b in zip(loads, loads[1:]):
        if a["vaddr"] + a["memsz"] > b["vaddr"]:
            errors.append(f"PT_LOAD 0x{a['vaddr']:x}-0x{a['vaddr'] + a['memsz']:x} overlaps the one at 0x{b['vaddr']:x}")
    for kind, name in ((PT_INTERP, "PT_INTERP"), (PT_DYNAMIC, "PT_DYNAMIC")):
        for p in (q for q in phdrs if q["type"] == kind):
            lo, hi = p["vaddr"], p["vaddr"] + p["filesz"]
            cover = [l for l in loads if l["vaddr"] < hi and lo < l["vaddr"] + l["memsz"]]
            ok = len(cover) == 1 and cover[0]["vaddr"] <= lo and hi <= cover[0]["vaddr"] + cover[0]["filesz"] \
                and cover[0]["offset"] - cover[0]["vaddr"] == p["offset"] - p["vaddr"]
            if not ok:
                errors.append(f"{name} at 0x{lo:x} is not mapped from its own file bytes by exactly one PT_LOAD")
    return errors


def main():
    bad = 0
    for path in sys.argv[1:]:
        for e in check(path):
            print(f"{path}: {e}", file=sys.stderr)
            bad = 1
    sys.exit(bad)


if __name__ == "__main__":
    main()
