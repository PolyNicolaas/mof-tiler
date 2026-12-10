# Crystal shape and growth (Crystal mode)

What it does: finds the likely growth faces of a crystal from its structure, gives each
face family a growth rate, builds the crystal shape for those rates, and makes a video of
the crystal growing from a nucleus to microns.

## Method

1. **Symmetry from the structure.** Lattice rotations that keep the cell metric are kept
   if they map the points (net vertices of a tiling scene, or the atoms of a CIF) onto
   themselves with some translation. All translations are kept, so lattice centring,
   screw axes and glide planes are included. (UiO-66, Fm-3m: 192 operations; ZIF-8,
   I-43m: 96; NU-1301, Fd-3m: 192.)
2. **Face families.** Planes (hkl) up to a chosen Miller index, grouped by symmetry
   (with Friedel pairs, as morphology is centrosymmetric). For each family the
   effective spacing skips systematically absent reflections: d_eff = d_hkl / n, with n
   the first multiple of (hkl) that is not absent.
3. **Default growth rates.**
   - *BFDH*: rate proportional to 1/d_eff (Donnay & Harker 1937).
   - *Attachment (framework links per growth slice)*: the framework links (net edges, or
     bonds) that a new slice of the face, one d_eff thick, makes with the crystal, per
     unit-cell content: links cut per area by the best-placed plane x V/d_eff. Rate
     proportional to it, as in the Hartman-Perdok attachment-energy picture (Hartman &
     Perdok 1955).
   Each family's rate can then be scaled (log slider, 0.1x to 10x): this is where a
   modulator, capping agent or solvent effect goes in.
4. **Shape (Wulff construction).** The crystal is the intersection of half-spaces
   n.x <= r_i for all faces; computed through the convex hull of the dual points n/r_i.
   The panel reports each family's share of the surface.
5. **Growth.** All faces start at the same distance from the centre (a nucleus about one
   cell across) and move out at their rates; fast faces shrink and vanish. In **Grow →
   Rates during growth** each family has a rate at the nucleus (start, from Faces) and one
   at the final size (end). They change either **gradually** (geometrically with the
   crystal's size: the same factor for every tenfold growth, as a modulator or capping agent
   that builds up) or **at a size** (a modulator added part-way). The faces' distances are
   integrated in steps of about 1% of the size, so a face that slows can come back after it
   has vanished. Scripts: `growthVideo({"rates": {"{111}": [1, 0.3]}, "rateChange":
   "gradual"})`.
   **Run by cell count (default).** Grow → "Run by" = *Unit cell count*: you set how many
   unit cells the crystal ends with (e.g. 2000), and every frame shows the cells actually
   used, as blocks or as the cages of the natural tiling (after Tile). A block is the cell's
   Wigner–Seitz cell by default (space-filling, with the lattice's own shape: a hexagonal prism
   for a hexagonal lattice, so a hexagonal rod is built of hexagonal blocks) or its
   parallelepiped (`blockShape: "box"`); each is coloured as the face family it lies under (the
   face plane it is nearest to going out; `blockColor: "one"` for one colour), and outlined while
   there are at most 4,000. By final size, one representation is drawn at a time (cages, cells,
   then the faceted crystal), switching where the next one leads, rather than see-through
   cross-fades that showed every hidden edge. Previews keep to the clock (late frames are
   skipped); recordings draw every frame. A cell counts
   when its centre is inside all face planes; the count goes up a layer at a time, so the
   last frame can pass the target a little (300 asked → 329 on ZIF-8). The overlay reads
   "N unit cells · size across". Counts up to 10 million work: cells are counted row by row
   (each row of the lattice inside the crystal is one interval, found from the face planes
   without visiting its cells), and only the cells within two cells of the surface on the
   side the camera sees are drawn (cages: copies of each tile's shape, outlined while there
   are at most 3,000). A million cells: about 1 s to set up, ~80,000 blocks drawn. The last
   frame kept on screen is drawn all round, so it can be turned. Scripts: `growthVideo({"by": "cells", "endCells": 2000,
   "draw": "cages"})`. "Run by" = *Final size* keeps the older behaviour below: the
   video zooms out on a log
   scale with a scale bar, showing the cages of the natural tiling (small sizes), the
   unit cells (up to ~40 cells across), then the faceted crystal.

## Surface chemistry of a face (Surface step)

From the atoms of a CIF: the structure is split into building units by removing
metal-ligand bonds (carbon-containing pieces are linkers; metal clusters keep their oxo,
hydroxo and aqua groups as nodes; unbonded atoms are left out). A face (hkl) is placed so
that whole units lie below it (a unit belongs to the crystal if its centre does); only
bonds between units, i.e. metal-ligand coordination bonds, are broken. Every distinct
termination is listed with what it exposes per nm^2 of surface:

- *nodes on top*: open metal sites (bonds a surface node has lost),
- *linkers on top*: dangling linker ends (bonds a surface linker has lost).

The slab is drawn with broken bonds as stubs and exposed atoms haloed, viewed from the
top, side or tilted. These sites are where solvent, modulators and capping agents bind,
which is the chemical meaning of a face's growth rate.

UiO-66: {111} 6.4 and {100} 7.4 broken Zr-O bonds per nm^2 (either termination).

COFs (no metals): units are the monomers, split at the linkage bonds made in COF synthesis
(boronate ester B-O, B-N, imine C=N); boroxine B3O3 rings stay whole as 3-connected
nodes (split at their B-C bonds). Monomers joined to three or more others are nodes.
Checked: COF-5 -> HHTP nodes + diboronic acid linkers; COF-1 -> B3O3 nodes + phenylene;
COF-102 -> B3O3 + TBPM nodes. Stacking faces of 2D COFs break no bonds.

Weak contacts: for the attachment model, close non-bonded contacts (3.0-4.2 A between
heavy atoms not joined by three or fewer bonds, e.g. pi-stacking of 2D layers) count as
links with weight 0.1, so growth across stacked layers is slow but finite.

## Checks

| structure | model | predicted | known habit |
|---|---|---|---|
| UiO-66 (fcu) | BFDH | {111} 78% + {100} 22% (truncated octahedron) | octahedra to truncated octahedra |
| ZIF-8 (sod) | BFDH | {110} 100% (rhombic dodecahedron) | rhombic dodecahedra |
| NU-1301 (nun) | BFDH | {111} 100% (octahedron) | |
| NU-1000 (csq, P6/mmm) | BFDH | {100} 80% + {001} 20%: hexagonal rod, length/width ~2 | hexagonal rods with six rectangular {100}-type facets, ~75 nm to ~15 um |
| ZIF-3 (dft, P4_2/mnm), random pick | both | prisms with four {110} sides (BFDH pointed {101} ends; attachment flat {001} ends) | "prism-shaped crystals", crystal 0.20 x 0.20 x 0.15 mm (Park et al., PNAS 2006) |
| NU-1000 | attachment | {100} 84%, {101} 9%, {001} 7%: rod with bevelled ends, L/W ~3 | |

NU-1000 was tested from its csq net placed in the published cell (a = 39.27 A,
c = 16.57 A, COD 7230579, CC0): `app/examples/NU-1000-csq-net.cif` (Zr = Zr6 node
centres, C = linker centres, links listed in the bond table). Slowing {100} (x0.45) gives
long rods (L/W ~4.6, the usual micron-long rods); slowing {001} (x0.35) gives short
hexagonal prisms (L/W ~0.7), the direction in which c-axis growth control by a formic
acid modulator has been reported for the related NU-1008.

## Limits

These are geometric estimates. Real habits depend on solvent, modulators, supersaturation,
defects and surface chemistry, none of which is simulated; the rate sliders are how that
knowledge is put in. Growth assumes constant (or piecewise constant) rates per face and
no ripening, twinning or intergrowth.

## Making a video

Options include a camera orbit round the crystal (degrees over the video) and a gentle
up-and-down sweep.


- In the app: Crystal mode -> Grow -> Record video (MP4 of exactly the set length, via
  WebCodecs; Chrome or Safari 16.4+).
- Headless: a step `["growthVideo", {"seconds": 14, "changeAt": 3000, "changeRates": {"{100}": 0.45}, "w": 1920, "h": 1080, "save": "growth.mp4"}]` for `tools/mof_tiler.py` (after `["mode", "crystal"]`); see [SCRIPTING.md](SCRIPTING.md)

## References

- G. Wulff, Z. Kristallogr. 34, 449 (1901) - equilibrium/growth shape construction.
- J. D. H. Donnay and D. Harker, Am. Mineral. 22, 446 (1937) - BFDH with space-group extinctions.
- P. Hartman and W. G. Perdok, Acta Cryst. 8, 49-52 (1955) - periodic bond chains and morphology.
- A. A. Chernov, Sov. Phys. Crystallogr. 7, 728 (1963) - steady-state growth shape (Frank–Chernov).
- P. Hartman and P. Bennema, J. Cryst. Growth 49, 145 (1980), doi:10.1016/0022-0248(80)90075-5 - rate vs attachment energy (rate contrast).
- Shape diagrams (Crystal → Shapes): M. Salvalaglio et al., Angew. Chem. Int. Ed. 52, 13369
  (2013), doi:10.1002/anie.201304562; steady-state shapes, R. C. Snyder and M. F. Doherty,
  AIChE J. 53, 1337 (2007), doi:10.1002/aic.11132; attainable regions, M. A. Lovette et al.,
  AIChE J. 58, 1465 (2012), doi:10.1002/aic.12707. More in
  [SHAPE_DIAGRAM_READING.md](SHAPE_DIAGRAM_READING.md).
- mp4-muxer (MIT, Vanilagy) and three.js ConvexHull (MIT) are vendored in app/vendor.
