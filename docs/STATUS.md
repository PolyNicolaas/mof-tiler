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
| NU-1301, CCDC 1537423 | unknown 3-c net (1440 vertices / cell) | [7^24.8^60.9^4.10^12]+2[10^12]+2[7^6.9^2]+5[8^6]+6[7^2.8^3.10^2] | **does not reproduce nun** (1632 vertices expected); same result with guessed or app bonds and with every clustering; 96 untagged C280/C302 overlaps (0.78 Å) need a decision; under investigation |
