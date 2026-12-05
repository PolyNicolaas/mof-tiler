# mof-tiler

Natural-tiling figures of metal–organic frameworks, in the style of the
O'Keeffe / Delgado-Friedrichs 3dt pictures, built entirely from open-source parts.

![NU-1301 (nun net), natural tiling viewed down a 3-fold axis](docs/img/nun-3fold.png)

*NU-1301's net **nun**: the dodecahedral [10¹²] cavity (green) with prisms, cuboctahedral
cages and the larger cavities around it. Rendered by mof-tiler.*

## Pipeline

```
net name / CIF ──► net (CrystalNets.jl) ──► symmetric embedding (webGavrog) ──►
natural tiling (mof-tiler engine) ──► scene.json / tiling.cgd ──► viewer (three.js) ──► PNG
```

| Part | Where | What it does |
|---|---|---|
| `engine/` | Julia package `MofTiler` | finds the natural tiling of a 3-periodic net (Blatov et al. 2007 rules), exports scenes and 3dt-compatible `.cgd` tilings |
| `engine/js/embedJson.js` | Node.js helper for webGavrog | symmetric (Systre-style) embedding and space group |
| `app/` | web app (same layout as Unbroken: step rail, settings panel, toolbars) | **Atoms**: open any CIF (symmetry expanded), find disorder groups, partial occupancy, clashes and loose molecules, and let *you* decide each change (keep / remove / select and delete, undo, edits listed in the cleaned CIF); ball-and-stick, sticks or space filling, hydrogens hidden by default, Jmol element colours, unit-cell repeats. **Tiles**: per-type colours, cluster shells, front cut, 3-fold/face views, glossy or matte; click cages to select, hide or isolate them (undo; saved in the style file with the camera). **Net**: the net found in the structure (vertices at the real building-unit centres, atoms faded behind) side by side with a reference drawing of the same net; linked rotation, click a vertex to find it in both, warns when the structure collapses to a different graph than the reported net. **Images**: presets for slides, journal columns, TOC graphics and posters, or any size in px/cm/in; PNG, or **SVG/PDF with real vector shapes**; automatic legends, Miller indices on crystal faces, scale bars and cell axes; orthographic views and a view lock for matched panels. **Figure composer**: panels with letters and captions at ACS/RSC/Nature/Science/Cell column widths or on a slide, exported as PDF, SVG or PNG, with a draft methods paragraph per panel. **Turntable videos** of any view (spin or rock, exact-length MP4). **Depth cues**: fog, ambient occlusion and shadows. **Pores** (largest empty spheres), **cutaways** and a predicted crystal **built from its cages**; a colour-blind and greyscale check. **Projects**: one file reopens everything as it was. **3D models**: STL for printing, GLB and USDZ with colours. **Batch**: the same figure steps for a folder of CIFs ([docs/FIGURES.md](docs/FIGURES.md)). Slow steps run with a progress badge; CIF reading runs in a background worker |

## Status

Early, working prototype.

- **Natural tilings:** reference nets pass (pcu, dia, sod, srs, fcu, lta, fau, mtn, cds, nun);
  see `engine/test/runtests.jl`. On 84 published MOF/ZIF CIFs, every zeolite-type ZIF tiled from its
  real crystal matches the IZA tiling ([VALIDATION.md](docs/VALIDATION.md)). A full check against the IZA zeolite tiling database is in
  `engine/test/run_iza.jl`; current results are in [docs/STATUS.md](docs/STATUS.md).
  Rule (e) ("modified natural tilings") is not implemented yet.
- **Input:** CIFs load and clean up in the app. The engine turns a cleaned CIF into its net
  (CrystalNets.jl clustering) and tiles it **in the crystal's own frame**, so the app can draw the
  atoms inside the cages (cleaned UiO-66: **fcu**, octahedral + tetrahedral cages). Nets can also
  be given by RCSR/IZA name.
- **App:** browser viewer works. Agents and scripts drive it through `window.mofTilerAPI` or
  headlessly with `tools/mof_tiler.py` ([docs/FIGURES.md](docs/FIGURES.md)); the macOS desktop app
  (Tauri) and an MCP wrapper are planned.

## Quick start

```bash
scripts/setup.sh                                   # Julia packages + webGavrog embedder
julia --project=engine engine/bin/moftiler.jl net nun --out app/examples/nun.json --cgd nun.cgd
julia --project=engine engine/bin/moftiler.jl cif my_cleaned.cif          # -> my_cleaned.tiles.json
scripts/serve.sh                                   # then open http://localhost:8000
scripts/check.sh                                   # checks before pushing (CI runs the same)
```

In the app: **Structure → Open** a CIF, **Clean up** (one click for the usual choices), then
**Tiles → Find the natural tiling** (runs the engine through `scripts/serve.sh`), choose the
cluster and **3-fold**, and **Export ▾** a picture (PNG, SVG, PDF), a 3D model (STL, GLB, USDZ)
or a video, or **Add to figure** and arrange panels in **Figure**. How to make figures: [docs/FIGURES.md](docs/FIGURES.md). Agents: start with [AGENTS.md](AGENTS.md) and the tested recipes in [tools/recipes](tools/recipes).
For scripted figures, a list of steps run headlessly (see [docs/FIGURES.md](docs/FIGURES.md)):

```bash
echo '[["openTiling", "examples/nun.json"], ["view", {"tileAxis": "vertex", "ortho": true}],
       ["picture", "pdf", {"w": 2000, "h": 2000, "save": "nun.pdf"}]]' | python3 tools/mof_tiler.py - --out figs/
python3 tools/mof_tiler.py batch my_cifs/ steps.json --out figs/ --tile     # a whole series
```

Finished tilings are cached by the engine (`~/.cache/mof-tiler`), so a tiling that took minutes is
instant the second time.

## Citing

If you use figures from this tool, please cite the methods it relies on; see
[docs/REFERENCES.md](docs/REFERENCES.md). Third-party licenses are audited in
[docs/LICENSE_AUDIT.md](docs/LICENSE_AUDIT.md).

## License

MIT. Bundled three.js is MIT (see `app/vendor/THREE_LICENSE`). webGavrog (Apache-2.0) is
fetched at setup time, not committed.
