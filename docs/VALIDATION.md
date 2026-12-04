# Validation on published MOF structures

Run on 84 CIFs from two open sets: the RASPA2 structure library (MIT, simulation-ready MOFs and ZIFs,
https://github.com/iRASPA/RASPA2) and the CrystalNets.jl test MOFs (MIT). Re-run with

```bash
julia --project=engine engine/test/validate_mofs.jl results.tsv path/to/*.cif
```

Checks, per structure:

- **Net**: the net found by CrystalNets.jl (SingleNodes clustering) against the literature net (`EXPECTED_NET` in the
  script). ✓ = same, — = no literature value entered, ≠ = different (see notes).
- **Tiling**: the natural tiling. Its topology is found on the symmetric embedding of the crystal's own net, then the
  tiles are placed at the building units' real centroids (**crystal** frame, atoms can be drawn inside). When the
  crystal's building units collapse to a different graph than the reported net (rod MOFs, rht family), the reported
  net is tiled in its **ideal** frame instead, without atoms.
- **IZA**: for nets that are also zeolite nets, the tiling against the IZA-SC natural-tiling sheet.

## Summary (2026-12-03)

- Zeolite-type ZIFs: **13 / 13** tilings built from the real crystals match the IZA sheets (sod, rho, lta, mer, gis, dft, npo).
- Crystal-frame tilings agree with the ideal-net tiling in all cases (68 structures).
- Nets: 43 match the literature; 6 differ: the rht family (NU-100, NU-108-Cu, PCN-61, PCN-68) is reported as **nts**, a
  different but standard deconstruction (branch points of the hexacarboxylate as separate nodes), not an error;
  the NU-108-Zn file gives **pcu** and the ZIF-69-crystal file gives **npo** (both worth a look at the files).
- Not analysed: CAN-12 (no cell in the file), Cd₃BTB₂ (no 3-periodic framework with guessed bonds). MIL-100 and
  ZIF-5 were still running when this table was made (very large cells).

## Results

| Structure | Net | vs literature | Natural tiling | Frame | IZA |
|---|---|---|---|---|---|
| CAN-12 | — | ArgumentError: Invalid CIF file (cannot find "_cell_length_a | | | |
| Cd3BTB2 | — | no 3-periodic framework found (check the clean-up) | | | |
| Co(2,6-NDP) | pts | — | `[4^2.8^2]+[8^4]` | ideal |  |
| Co-DOBDC | 3-daopgiibfasa | — | `[3^48.6^6.12^2]` | crystal |  |
| CoBDP | pts | — | `[4^2.8^2]+[8^4]` | ideal |  |
| CoBDP-Dubbeldam | pts | — | `[4^2.8^2]+[8^4]` | ideal |  |
| Cu-BTC | tbo | ✓ | `[6^8.8^6]+[8^6]+2[6^4]` | crystal |  |
| HKUST-1 | tbo | ✓ | `[6^8.8^6]+[8^6]+2[6^4]` | crystal |  |
| IRMOF-1 | pcu | ✓ | `[4^6]` | crystal |  |
| IRMOF-1-Ar | pcu | ✓ | `[4^6]` | crystal |  |
| IRMOF-10 | pcu | ✓ | `[4^6]` | crystal |  |
| IRMOF-11 | pcu | — | `[4^6]` | crystal |  |
| IRMOF-12 | pcu | ✓ | `[4^6]` | crystal |  |
| IRMOF-13 | pcu | — | `[4^6]` | crystal |  |
| IRMOF-14 | pcu | ✓ | `[4^6]` | crystal |  |
| IRMOF-15 | pcu | — | `[4^6]` | crystal |  |
| IRMOF-16 | pcu | ✓ | `[4^6]` | crystal |  |
| IRMOF-2 | pcu | ✓ | `[4^6]` | crystal |  |
| IRMOF-3 | pcu | ✓ | `[4^6]` | crystal |  |
| IRMOF-4 | pcu | ✓ | `[4^6]` | crystal |  |
| IRMOF-5 | pcu | ✓ | `[4^6]` | crystal |  |
| IRMOF-6 | pcu | ✓ | `[4^6]` | crystal |  |
| IRMOF-7 | pcu | ✓ | `[4^6]` | crystal |  |
| IRMOF-8 | pcu | ✓ | `[4^6]` | crystal |  |
| IRMOF-9 | pcu | — | `[4^6]` | crystal |  |
| MAF-X8 | pts | — | `[4^2.8^2]+[8^4]` | ideal |  |
| Mg-DOBDC | 3-daopgiibfasa | — | `[3^48.6^6.12^2]` | crystal |  |
| MgMOF-74 | 3-daopgiibfasa | — | `[3^48.6^6.12^2]` | crystal |  |
| MgMOF-74-extended-VASP | 3-ejzaaxzitmus | — | `(none)` | crystal |  |
| MgMOF-74-VASP | 3-daopgiibfasa | — | `[3^48.6^6.12^2]` | crystal |  |
| MIL-100 | moo | ✓ | `[10^12.12^4]+2[10^12]+2[4^6.12^2]+17[4^6]+18[4^5.10^2]` | crystal |  |
| MIL-101 | mtn-e | ✓ | `[3^28.5^12.6^4]+2[3^20.5^12]+17[3^4]` | crystal |  |
| MIL-140A-DFT | 3-fwoqyabubvov | — | `[3^8.8^2]+2[3^2.8^2.9^2]` | crystal |  |
| MIL-140B-DFT | 3-rymqacnoxlex | — | `[3^2.8^2.9^2]+[3^4.8^2]` | crystal |  |
| MIL-140C-DFT | 3-fwoqyabubvov | — | `[3^8.8^2]+2[3^2.8^2.9^2]` | crystal |  |
| MIL-140D-DFT | 3-rymqacnoxlex | — | `[3^8.8^2]+2[3^2.8^2.9^2]` | crystal |  |
| MIL-47 | bpq | — | `[3^2.6^2.8^2]+[3^2.8^2]` | ideal |  |
| MIL-53(Cr)ht | bpq | — | `[3^2.6^2.8^2]+[3^2.8^2]` | ideal |  |
| MIL-53(Cr)lt | bpq | — | `[3^2.6^2.8^2]+[3^2.8^2]` | ideal |  |
| MIL-88A-dry | acs | ✓ | `[4^3.6^2]+[4^3]` | crystal |  |
| MIL-88A-open | acs | ✓ | `[4^3.6^2]+[4^3]` | crystal |  |
| MIL-88B-dry | acs | ✓ | `[4^3.6^2]+[4^3]` | crystal |  |
| MIL-88B-open | acs | ✓ | `[4^3.6^2]+[4^3]` | crystal |  |
| MIL-88C-dry | acs | ✓ | `[4^3.6^2]+[4^3]` | crystal |  |
| MIL-88C-open | acs | ✓ | `[4^3.6^2]+[4^3]` | crystal |  |
| MIL-88D-dry | acs | ✓ | `[4^3.6^2]+[4^3]` | crystal |  |
| MIL-88D-open | acs | ✓ | `[4^3.6^2]+[4^3]` | crystal |  |
| MOF-1-Dybtsev-dmol | pcu | — | `[4^6]` | crystal |  |
| MOF-177 | qom | ✓ | `[6^6]+2[6^3]` | crystal |  |
| MOF-177_ortho | qom | — | `[6^6]+2[6^3]` | crystal |  |
| MOF-200 | qom | ✓ | `[6^6]+2[6^3]` | crystal |  |
| MOF-205 | ith-d | — | `[5^12]+3[5^4]` | crystal |  |
| MOF-210 | toz | — | `[4^6.5^24]+2[4^3.5^6]+3[5^4]` | crystal |  |
| MOF-69c | 3-ktebawzoesuy | — | `[3^6.8^2.12^2]` | crystal |  |
| MOF-70 | pts-x | — | `[3^4.6^2.8^2]` | ideal |  |
| MOF-72 | 3-nmiwrashenpo | — | `[3^10.6^2.9^2.12^2]+[8^1.12^2]+3[3^2.8^1.9^2]` | crystal |  |
| Ni-DOBDC | 3-daopgiibfasa | — | `[3^48.6^6.12^2]` | crystal |  |
| NU-100SP | nts | ≠(rht) | `(none)` | ideal |  |
| NU-108-Cu | nts | ≠(rht) | `(none)` | ideal |  |
| NU-108-Zn | pcu | ≠(rht) | `[4^6]` | ideal |  |
| PCN-60 | nts | — | `(none)` | ideal |  |
| PCN-61 | nts | ≠(rht) | `(none)` | ideal |  |
| PCN-68 | nts | ≠(rht) | `(none)` | ideal |  |
| UIO-66 | fcu | ✓ | `[3^8]+2[3^4]` | crystal |  |
| UMCM-1 | muo | ✓ | `[4^3.5^6.12^2]+[4^3.5^6]` | crystal |  |
| ZIF-1 | crb | ✓ | `[4^2.6^4]+2[6^2.8^2]` | crystal | ✓ |
| ZIF-10 | mer | ✓ | `[4^12.8^6]+[4^8.8^2]+2[4^2.8^4]` | crystal | ✓ |
| ZIF-11 | rho | ✓ | `[4^12.6^8.8^6]+3[4^8.8^2]` | crystal | ✓ |
| ZIF-12 | rho | ✓ | `[4^12.6^8.8^6]+3[4^8.8^2]` | crystal | ✓ |
| ZIF-2 | crb | ✓ | `[4^2.6^4]+2[6^2.8^2]` | crystal | ✓ |
| ZIF-20 | lta | ✓ | `[4^12.6^8.8^6]+[4^6.6^8]+3[4^6]` | crystal | ✓ |
| ZIF-3 | dft | ✓ | `[4^2.6^2]+[4^2.8^4]+[6^2.8^2]` | crystal | ✓ |
| ZIF-4 | cag | ✓ | `[4^2.6^8]` | crystal |  |
| ZIF-6 | gis | ✓ | `[4^6.8^4]` | crystal | ✓ |
| ZIF-69-crystal | npo | ≠(gme) | `[3^2.6^3]+[6^3.12^2]` | crystal | ✓ |
| ZIF-7 | sod | ✓ | `[4^6.6^8]` | crystal | ✓ |
| ZIF-77 | pcu | — | `[4^6]` | crystal |  |
| ZIF-80 | npo | — | `[3^2.6^3]+[6^3.12^2]` | crystal | ✓ |
| ZIF-90 | sod | ✓ | `[4^6.6^8]` | crystal | ✓ |
| ZIF-96 | rho | ✓ | `[4^12.6^8.8^6]+3[4^8.8^2]` | crystal | ✓ |
| Zn-DOBDC | 3-daopgiibfasa | — | `[3^48.6^6.12^2]` | crystal |  |
| ZnBDCdabco | pcu | ✓ | `[4^6]` | crystal |  |
| ZnMOF-74-VASP | 3-daopgiibfasa | — | `[3^48.6^6.12^2]` | crystal |  |
| Zr-TPDC | fcu | ✓ | `[3^8]+2[3^4]` | crystal |  |

## Comparison with RCSR tilings (2026-12-04)

RCSR publishes a tiling for 1,506 of its nets as 3dt face lists
(O'Keeffe, Peskov, Ramsden & Yaghi, *Acc. Chem. Res.* 2008, **41**, 1782; http://rcsr.net).
`engine/js/tilingSignature.js` turns each file into a tile signature using webGavrog
(1,458 read; the raw RCSR files are not kept in this repository, only the derived
signatures in `docs/library/rcsr_3dt_signatures.tsv`). `engine/test/compare_rcsr.py`
compares them with the engine's natural tilings.

First 80 nets (full table: `docs/library/RCSR_COMPARISON.md`), after the fixes below:

| result | nets |
|---|---|
| same tiling as RCSR | **70** |
| different tiling | 2: bco, csq |
| no tiling found by the engine | 8 (alb, shp, stp: RCSR's tiling is not natural; soc: see below) |

Of the nets where both give a tiling, 70 of 72 (97%) agree.

Fixes found by this comparison:
- **Ring classes split by rounding.** Rings are grouped into symmetry classes by a
  fingerprint that includes rounded distances. Symmetric embeddings give values such as
  0.125 that sit exactly on a 0.01 rounding boundary, so symmetry-equivalent rings fell
  into different classes (soc: 62 classes instead of 9; lvt 12 instead of 4), and the
  engine could pick part of a symmetry orbit as faces. Distances are now rounded to
  0.001 with a small offset, and the environment search covers +-2 cells. This fixed
  bbk and bda.
- **Pillow tiles.** In bck, bbo, apd, bba the engine kept a strong ring that splits an
  RCSR tile into thin slivers whose two largest faces share more than half their edges.
  Face sets that give such tiles are repaired by removing one face class (whole symmetry
  classes, each tried), but a repaired tiling is used only when no face set is valid
  without repair (this also fixed lvt and baf). After the ring-class fix the rule is
  still needed for bck and apd, but it breaks bco: RCSR keeps the same [6^1.8^2]
  pillow tile in bco that it merges in apd, so no single rule matches both.
- **Non-reproducible embeddings.** webGavrog's spring embedder uses `Math.random`; the
  embed helper now seeds it, so a net always gets the same positions. Before, a net's
  tiling could depend on which nets ran earlier in the same process (bda).
- **Ring depth.** bbq, baq and bbw need 18-rings; the batch retries failures at depth 10.
- **RCSR files with old Mac line endings** (1,421 of them) are normalized; idp now reads.

Open issues:
- Tiling does not depend on the order faces are processed in (checked by shuffling).
- csq: RCSR splits a 12-gonal prism [4^12.12^2] into two [4^6.12^2] with a saddle
  12-ring that runs along half of each cap. All saddle rings of a prism share its centre,
  so the engine (which orders faces round an edge by ring centroid) sees them as
  coinciding and rejects them under rule (d). Breaking such ties by the rings' own
  vertices next to the edge is the principled fix, but it makes the search explode for
  csq and stp (over 25 minutes without finishing), so it is not used yet.
- The batch stops trying alternative face sets after 10 minutes per net and logs it.
- soc: its 8-rings are saddle-shaped. Faces are modelled as fans of triangles from the
  ring centroid, and for soc these fans of symmetry-equivalent rings intersect, so rule
  (d) rejects the rings RCSR uses and no tiling is found. csq has the same root cause
  (non-planar rings modelled by centroid fans). A better surface model for non-planar
  rings is the next step.
- "No tiling found": bbq, baq and bbw need rings of 18 (depth 10) and then match RCSR
  exactly; the batch now retries failures at depth 10. alb, shp and stp: RCSR's tiling
  uses a 3-face [4^3] tile or rings that cross their own symmetry copies, which the
  natural-tiling rules exclude, so RCSR's tiling there is not a natural tiling.
- The full comparison over all RCSR nets runs in GitHub Actions
  (Tile library workflow, `which = rcsr3dt`), which writes `docs/library/RCSR_COMPARISON.md`.
