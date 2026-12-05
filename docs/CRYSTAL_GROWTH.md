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
   - *Framework links cut per area*: the number of framework links (net edges, or bonds)
     cut by the best-placed plane of the family, per unit area of that plane. Planes
     that cut few links per area grow slowly, the idea behind the Hartman-Perdok
     attachment-energy picture (Hartman & Perdok 1955).
   Each family's rate can then be scaled (log slider, 0.1x to 10x): this is where a
   modulator, capping agent or solvent effect goes in.
4. **Shape (Wulff construction).** The crystal is the intersection of half-spaces
   n.x <= r_i for all faces; computed through the convex hull of the dual points n/r_i.
   The panel reports each family's share of the surface.
5. **Growth.** All faces start at the same distance from the centre (a nucleus about one
   cell across) and move out at their rates; fast faces shrink and vanish. Rates can be
   changed at a given size (a modulator added part-way). The video zooms out on a log
   scale with a scale bar, showing the cages of the natural tiling (small sizes), the
   unit cells (up to ~40 cells across), then the faceted crystal.

## Checks

| structure | model | predicted | known habit |
|---|---|---|---|
| UiO-66 (fcu) | BFDH | {111} 78% + {100} 22% (truncated octahedron) | octahedra to truncated octahedra |
| ZIF-8 (sod) | BFDH | {110} 100% (rhombic dodecahedron) | rhombic dodecahedra |
| NU-1301 (nun) | BFDH | {111} 100% (octahedron) | |

## Limits

These are geometric estimates. Real habits depend on solvent, modulators, supersaturation,
defects and surface chemistry, none of which is simulated; the rate sliders are how that
knowledge is put in. Growth assumes constant (or piecewise constant) rates per face and
no ripening, twinning or intergrowth.

## Making a video

- In the app: Crystal mode -> Grow -> Record video (MP4 of exactly the set length, via
  WebCodecs; Chrome or Safari 16.4+).
- Headless: `python engine/test/growth_video.py app SCENE OUT.mp4 '{"seconds":14,"changeAt":3000,"changeRates":{"100":0.45}}' 1920x1080`

## References

- G. Wulff, Z. Kristallogr. 34, 449 (1901) - equilibrium/growth shape construction.
- J. D. H. Donnay and D. Harker, Am. Mineral. 22, 446 (1937) - BFDH with space-group extinctions.
- P. Hartman and W. G. Perdok, Acta Cryst. 8, 49-52 (1955) - periodic bond chains and morphology.
- mp4-muxer (MIT, Vanilagy) and three.js ConvexHull (MIT) are vendored in app/vendor.
