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
