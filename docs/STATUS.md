# Validation status

## Reference nets (`engine/test/runtests.jl`)

All pass with the symmetric embedding: pcu, dia, sod, srs, fcu, lta, fau, mtn, cds, nun.

## IZA zeolite natural tilings (`engine/test/run_iza.jl`)

Tile signatures compared against the IZA-SC tiling sheets (239 frameworks have a
published signature). Partial run of 2026-12-03: **117 / 129 match (91%)**.

| Framework | Result | IZA note |
|---|---|---|
| AVE | DIFF | — |
| FAR | FAIL | simple |
| IFW | DIFF | modified natural tiling |
| ION | DIFF | — |
| IRR | FAIL | — |
| JSR | DIFF | simple |
| LOV | DIFF | — |
| MAR | FAIL | simple |
| OSO | DIFF | — |
| PTO | DIFF | non-strong rings. |
| STW | DIFF | — |
| UEI | DIFF | two-face edges |

Known gaps:

- rule (e) ("modified natural tiling" along weak-ring waists) is not implemented;
- ring classes come from a fingerprint, not the full symmetry group, so rare
  lumping or splitting of ring orbits can change the result;
- faces that are not strong rings (IZA "non-strong rings") are not searched by default.

## MOFs from CIFs (`moftiler.jl cif`)

Full run on published structures: [VALIDATION.md](VALIDATION.md).


| Structure | Net found | Tiling | Notes |
|---|---|---|---|
| UiO-66 (cleaned in the app) | **fcu** | [3^8]+2[3^4] | octahedral + tetrahedral cages, in the crystal frame |
| Nd cyamelurate, CCDC 2104592 (IRH-6/7) | **pts-x** | [3^4.6^2.8^2] | tiling not yet checked against a published one |
| NU-1301, CCDC 1537423 | **nun** (1632 vertices / cell, same graph as RCSR nun) | — | reproduces nun. Distance-guessed bonds miss strained C–C bonds of 1.8–2.0 Å in a disordered linker (C280–C288, C280–C300), leaving 48 linkers with a dangling arm (1440 vertices). The bonds listed in the CIF fix it: the engine falls back to them when guessed bonds leave dangling vertices, and the app adds listed bonds and tells the user to check them. |
