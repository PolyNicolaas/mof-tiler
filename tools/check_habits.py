#!/usr/bin/env python3
"""Known MOF crystal habits against the default ('net') growth-rate model (run by scripts/check.sh).

Habits as reported in K. Suresh, C. A. Carey, A. J. Matzger, Cryst. Growth Des. 2024, 24, 2288
(doi:10.1021/acs.cgd.3c01339) and K. Suresh et al., Chem. Eur. J. 2022, 28, e202200334:
MOF-5 grows as cubes ({100}), HKUST-1 as octahedra ({111}) and ZIF-8 as rhombic dodecahedra
({110}) without additives. The model passes when the family reported takes most of the surface.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mof_tiler import MofTiler

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CASES = [("MOF-5", "{100}"), ("HKUST-1", "{111}"), ("ZIF-8", "{110}")]

def main():
    bad = 0
    with MofTiler() as app:
        for name, fam in CASES:
            app.call("openCIF", os.path.join(HERE, "app", "examples", name + ".cif"))
            app.call("cleanup", "suggested")
            r = app.call("crystal", {"model": "net", "contrast": 1})
            pct = {f["label"]: f["surfacePercent"] for f in r["families"]}
            ok = pct.get(fam, 0) >= 85
            bad += not ok
            print(f"   {'ok  ' if ok else 'FAIL'} {name}: {fam} {pct.get(fam, 0)} % of the surface (reported habit: {fam})")
    if bad:
        print(f"{bad} habit check(s) failed"); sys.exit(1)

if __name__ == "__main__":
    main()
