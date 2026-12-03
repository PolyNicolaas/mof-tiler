# Validation status

## Reference nets (`engine/test/runtests.jl`)

All pass with the symmetric embedding: pcu, dia, sod, srs, fcu, lta, fau, mtn, cds, nun.

## IZA zeolite natural tilings (`engine/test/run_iza.jl`)

Comparison of tile signatures against the IZA-SC tiling sheets (239 frameworks with a
published signature). Run in progress; partial result on 2026-12-03:
**54 / 61 match (89%)**, 5 differ, 2 find no tiling. Known gaps:

- rule (e) ("modified natural tiling" along weak-ring waists) is not implemented;
- ring classes come from a fingerprint, not the full symmetry group, so rare
  lumping/splitting of ring orbits can change the result.
