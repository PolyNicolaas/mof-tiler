#!/usr/bin/env python3
"""Compare engine tilings with RCSR tilings.

usage: compare_rcsr.py RCSR_SIGNATURES.tsv ENGINE_TILINGS.tsv [more.tsv ...] [--md OUT.md]

RCSR_SIGNATURES.tsv: name<TAB>signature<TAB>group, made from the RCSR 3dt files by
    node engine/js/tilingSignature.js <webGavrog build> *-3dt.cgd
ENGINE_TILINGS.tsv: rows written by engine/test/batch_nets.jl.
Signatures are compared as multisets of tiles, reduced by the gcd of the counts.
"""
import re, sys
from math import gcd
from functools import reduce


def norm(sig):
    c = {}
    for m in re.finditer(r"(\d*)\[([^\]]+)\]", sig or ""):
        n = int(m.group(1) or 1)
        key = tuple(sorted(tuple(int(x) for x in t.split("^")) for t in m.group(2).split(".")))
        c[key] = c.get(key, 0) + n
    if not c:
        return None
    g = reduce(gcd, c.values())
    return frozenset((k, v // g) for k, v in c.items())


def read(path, col):
    out = {}
    for line in open(path):
        p = line.rstrip("\n").split("\t")
        if len(p) > col:
            out[p[0]] = p
    return out


def main(argv):
    md = None
    if "--md" in argv:
        i = argv.index("--md"); md = argv[i + 1]; del argv[i:i + 2]
    rcsr = read(argv[0], 1)
    ours = {}
    for f in argv[1:]:
        ours.update(read(f, 3))
    rows = {"match": [], "differ": [], "none": [], "error": []}
    for n, p in sorted(ours.items()):
        if n not in rcsr or norm(rcsr[n][1]) is None:
            continue
        sig = p[3]
        if sig == "(error)":
            rows["error"].append((n, sig, rcsr[n][1], p[4] if len(p) > 4 else ""))
        elif norm(sig) is None:
            rows["none"].append((n, sig, rcsr[n][1], p[4] if len(p) > 4 else ""))
        elif norm(sig) == norm(rcsr[n][1]):
            rows["match"].append((n, sig, rcsr[n][1], ""))
        else:
            rows["differ"].append((n, sig, rcsr[n][1], ""))
    tot = sum(len(v) for v in rows.values())
    print(f"compared {tot}: " + ", ".join(f"{k} {len(v)}" for k, v in rows.items()))
    for k in ("differ", "none", "error"):
        for n, a, b, note in rows[k]:
            print(f"  {k:6s} {n:10s} ours {a[:55]:55s} rcsr {b[:55]}")
    if md:
        with open(md, "w") as io:
            io.write("# Engine tilings compared with RCSR\n\n")
            io.write("Reference tilings: RCSR 3dt files (O'Keeffe, Peskov, Ramsden & Yaghi, "
                     "Acc. Chem. Res. 2008, 41, 1782; http://rcsr.net). Only the derived tile "
                     "signatures are listed here.\n\n")
            io.write(f"Compared {tot} nets: " + ", ".join(f"{len(v)} {k}" for k, v in rows.items()) + ".\n\n")
            io.write("| net | result | engine | RCSR |\n|---|---|---|---|\n")
            for k in ("differ", "none", "error", "match"):
                for n, a, b, note in rows[k]:
                    io.write(f"| {n} | {k} | `{a}` | `{b}` |\n")
    return rows


if __name__ == "__main__":
    main(sys.argv[1:])
