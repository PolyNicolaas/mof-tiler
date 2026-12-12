# Instructions for agents

mof-tiler turns a MOF crystal structure (a CIF) into pictures for papers and slides: the
framework, its pores, its net, its natural tiling (the cages), the predicted crystal shape and
the atoms at a crystal face. It saves one picture at a time (PNG, SVG, PDF), 3D models (STL,
GLB, USDZ) and videos (MP4). It does not lay out multi-panel figures: save each panel as its
own picture and leave the layout to the person.

You drive the same app a person uses: every button is a call on `window.mofTilerAPI`, and
`tools/mof_tiler.py` runs those calls in headless Chrome and writes the files. The aim is
pictures good enough to use as they come out, so **look at every file you make before you hand
it over.**

| Read | For |
|---|---|
| this file | the workflow, what to check, what to leave to a person |
| [docs/API.md](docs/API.md) | every call: arguments, options, allowed values, defaults (generated from the code) |
| [docs/SCRIPTING.md](docs/SCRIPTING.md) | the driver, step lists, recipes, Python, batches |
| [docs/GUIDE.md](docs/GUIDE.md) | what each setting does on screen (the person's guide) |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | when something fails |
| [docs/DEVELOPING.md](docs/DEVELOPING.md) | changing mof-tiler itself |

## 1. Check the setup

```bash
python3 tools/mof_tiler.py help          # prints the calls: the driver and the app work
python3 tools/mof_tiler.py recipes       # the ready-made recipes
```

If `help` fails, see [docs/INSTALL.md](docs/INSTALL.md) (Playwright, Chrome). Finding a tiling
(`tile`) also needs Julia on `PATH` (or in `$JULIA`) and the engine's packages, installed once:

```bash
scripts/setup.sh                         # about a minute; then tile() works
```

Without Julia you can still draw structures, pores, crystal shapes and surfaces, and open
tilings made elsewhere (`openTiling`).

## 2. Choose how to drive it

- **A recipe** when the request matches one: one command, tested.
- **A step list** (JSON) for a fixed set of pictures.
- **A Python session** when you need to look at results and decide: one browser stays open,
  you read `state()`, save a picture, look at it, adjust, save again. Prefer this for any
  structure you have not seen before.

`MofTiler()` starts the app and its local server; `tile()` then runs Julia, so Julia must be on
the `PATH` of your Python process, or in `$JULIA`.

```python
import sys; sys.path.insert(0, "tools")
from mof_tiler import MofTiler, ApiError
with MofTiler() as app:
    print(app.call("openCIF", "/abs/path/MOF.cif")["structure"])
    print(app.call("cleanup", "suggested"))
    app.call("view", {"along": "c", "ortho": True})
    app.save("picture", "png", {"w": 1600, "h": 1600, "dpi": 300}, out="figs/check.png")   # then look at it
    print(app.info)       # what was saved: widthCm, heightCm, dpi, fontPt, vector
```

Calls are checked. A misspelt option, a wrong value or a call made before anything is open
fails at once with a message that names the call and says what is allowed or what to open
first, e.g. `atoms(): option style "ballstik" is not one of "ballstick", "stick",
"spacefill".` Read the message and fix the call; `help('call')` describes any call.

## 3. The workflow

1. **Open** the CIF: `openCIF("/abs/path.cif")`. `state()["structure"]` gives the atom count,
   formula and `unresolved` problems. A CIF that cannot be read fails with the reason.
2. **Clean up**: `cleanup("suggested")` returns `{edits, unresolved, atoms}`.
   - `edits` should be a short list. If it removed a large share of the atoms, look before
     going on.
   - `unresolved` must be empty before tiling. If it still lists `disorder`, `partial` or
     `clash`, say so rather than guessing. For clashes, `state()` cannot decide for you, but
     the app's Clean up card says whether removing each side would cut the framework; when
     every way would (strain in a modelled structure, as in NU-1301), keeping them is right.
   - Compare `state()["structure"]["formula"]` with `cifFormula` (the CIF's own
     `_chemical_formula_sum` × Z); `matchesCif` says whether they agree. Fewer atoms than the CIF
     is expected when solvent was removed; more atoms means a disorder was kept twice: say so.
   - When a disorder group or low-occupancy site is removed, its hydrogens bonded to kept atoms
     (hydroxyls, water) stay (`{"keepH": false}`: they go with their group). A group disordered
     about a symmetry element (PART -n, e.g. ZIF-8's methyl hydrogens) keeps one orientation.
     Whether hydrogens are drawn is separate: `atoms({"hydrogens": true})`.
3. **Tile** (only for cages, nets and cage-built crystals): `tile()`, then check that
   `state()["loaded"]["signature"]` is set. Seconds to minutes the first time, cached after.
4. **Show** what was asked (table below), then `view`, `look` and `labels`. Settings stay until
   you change them, across pictures and modes: pores, hydrogens, labels, look and the lock.
   Pores, for instance, are drawn wherever atoms are, also inside tiles. Before each picture,
   turn off what it should not show (`pores({"show": false})`).
5. **Save**: `picture`, `model`, `video` or `growthVideo` with `{"save": "file"}` (step lists)
   or `app.save(...)` (Python).
6. **Look** at every file (section 5), fix and save again.
7. **Report** (section 7), with `methods()` text the person can paste into their methods.

## 4. From a request to calls

| The person asks for | Calls |
|---|---|
| The framework | `atoms({"cells": [2,2,1]})`, `view({"along": "c", "ortho": true})` |
| Its pores | add `pores({"show": true})`; for figures with the framework in front: `pores({"show": true, "opacity": 1, "size": 0.6})` (spheres drawn at 60%, sizes reported unchanged) (opacity 0.2 by default; the legend lists diameters). These are the cavities' largest included spheres; for the windows between them see apertures. Looking down a cell axis, cavities of different sizes can lie behind one another, so the colours mix: say so in the caption, or look along another direction (e.g. `[1,1,0]`) |
| The cages (natural tiling) | `tile()`, `mode("tiles")`, `tiles({"shells": 1})`, `view({"tileAxis": "vertex", "ortho": true})` (3-fold axis; also `"fourfold"`, `"twofold"`, or `"along"` a cell direction); framework inside: `tiles({"showAtoms": true, "tileOpacity": 0.4})`; poster style (rounded edges, no rims, metallic, saturated colours): `tiles({"poster": true})`, or `{"bevel": 0.12}` alone |
| One cage with its framework | `tiles({"shells": 1, "typeShells": {"0": 0}, "showAtoms": true, "atomTiles": "centre", "tileOpacity": 0.35})` (type 0 alone; use the cage's index from `tiles()["types"]`); `atomMargin` (Å, default 1.5) sets how far past its faces atoms may reach |
| How the cage types pack | `tiles({"pack": true})`: one tile of each kind joined face to face; `{"pack": false}` returns to the cluster |
| One cage type alone | `tiles({"shells": 0, "hidden": [i, ...]})` with indices from `tiles()["types"]` |
| The crystal shape | `crystal({"model": "net"})` (the default: growth rates from the links made per slice, which gets MOF-5, HKUST-1 and ZIF-8 right) or `{"model": "bfdh"}`; `{"contrast": 0.7}` moves rates towards equal (rounder), above 1 more extreme; a slower-growing family gets larger: `crystal({"rates": {"{111}": 0.5}})` (only families in `state()["crystalFamilies"]`). The two models can disagree: say which one you used. The result's `source` says what the shape came from (the structure's atoms when one is open) |
| Every shape the face rates can give | `shapes({"families": 5, "samples": 2000})` lists the kinds (which families show, how common, rod/plate/block, a set of rates for each); `{"use": i}` shows kind i. Say that these are Wulff shapes of model rates |
| Rates from a measured crystal | `fitCrystal({"areas": {"{100}": 70, "{111}": 30}})` or `fitCrystal({"dims": [975, 415, 240]})` (length, width, thickness); read `error` and `note`: a large error means no rates of these families give that shape |
| A crystal face's chemistry | `surface("{111}", {"view": "tilt"})`; `terms` lists the possible cuts, cheapest first; `{"termination": i}` picks one (e.g. linkers or metals on top) |
| The framework in some cages only | `tiles({"showAtoms": true, "atomTiles": "centre"})`, or a list of tile type indices and tile keys (`tiles()["shown"]` lists the keys of the tiles drawn) |
| The windows (apertures) between cages | after `tile()`, in Tiles mode: `tiles({"shells": 1, "shrink": 0.8})`, `apertures({"show": true})`. Each window is drawn true to size: a pipe as wide as its pore-limiting diameter across the gap between the two tiles (`{"style": "pipe"}`, the default; `shrink` below 1 gives the gap; `{"rings": false}` drops the ring outlines on the faces), or as its free area, flat in the shared face (`{"style": "opening"}`, best with `tileOpacity` 0.25); the result and legend give the pore-limiting diameter, the widest × narrowest free spans (1 Å probe) and the area. With several cages, only the windows between cages that are drawn (`{"outer": true}` adds the rest). Hide a kind: `{"hidden": ["4-ring"]}`; all off: `{"show": false}`. Pores and windows as one network: `pores({"show": true})`, then `{"necks": true}` with one cage and its neighbours (`tiles({"shells": 1, "typeShells": {...other types: 0}, "tileOpacity": 0.15})`) and `pores({"opacity": 1, "size": 0.7})`: balls and pipes |
| A crystal made of its cages | after `tile()`: `cagesCrystal({"across": 8, "cut": true})` |
| A crystal axis pointing up | `view({"along": [1,1,0], "up": "c"})` (also keeps a series upright; works in every mode) |
| Pictures to compare (series, before/after) | first view `view({..., "ortho": true, "lock": true})`, then one `picture` per case; `view({"lock": false})` after |
| Inside of a cluster | `section({"on": true, "along": "view", "depth": 0})` |
| One layer of pores (down a cell axis, where cavities of different sizes lie behind one another) | `section({"on": true, "along": "view", "depth": -0.1})`: whatever is centred in front of the cut goes, so the front layer of cavities is removed |
| Slide pictures | `labels({"fontPt": 16})`, `picture("png", {"w": 1600, "h": 1600, "dpi": 300})` |
| Journal pictures | `labels({"fontPt": 7})`, `picture("pdf", {"w": 1960, "h": 1960, "dpi": 600})` (8.3 cm column) |
| Dark slides | `look({"bg": "slide"})`, or `picture(..., {"transparent": true})` |
| 3D print / 3D file | `model("stl", {"size": 80})` (mm) / `model("glb")` |
| A turning view | `video({"seconds": 8})`; growth: `growthVideo({"seconds": 12, "by": "cells", "endCells": 2000})` (minutes; `"draw": "cages"` after tile; blocks are Wigner–Seitz cells coloured by face: `"blockShape": "box"`, `"blockColor": "one"` to change) |
| Colours and visibility of each part | atoms: `atoms({"colors": {"Cu": "#2f6fd6"}, "hydrogens": false, "cellEdges": false})`; pores: `pores({"colors": [...], "hidden": [1]})`; windows: `apertures({"colors": [...], "hidden": ["4-ring"]})`; tiles: `tiles({"colors": [...], "hidden": [type], "hiddenTiles": [...], "outlineColor": "#hex" or "tile", "edgeWidth": 0})`; element sizes: `atoms({"sizes": {"Zr": 1.6}})`; crystal faces: `crystal({"colors": {"{111}": "#hex"}})` or `{"oneColor": "#hex"}`; net: `net({"edgeColor": "#hex", "vertexColors": {...}})`; broken bonds: `surface(..., {"cutColor": "#hex"})`; outlines, cell box, background, text: `look(...)`; legend, scale bar, axes, face labels: `labels(...)`. The results of `tiles`, `pores` and `apertures` list the colours in use |
| Colour-blind check | `see("deuter")`, `see("grey")`, then `see("")`; or `look({"palette": "okabeIto"})` |

Run on the example files, this list makes a framework picture with pores and a crystal shape:

<!-- run: AGENTS example -->
```json
[["openCIF", "{cif}"],
 ["cleanup", "suggested"],
 ["pores", {"show": true}],
 ["view", {"along": "c", "ortho": true}],
 ["labels", {"legend": true, "scale": true, "fontPt": 7}],
 ["picture", "png", {"w": 1960, "h": 1960, "dpi": 600, "save": "{name}_pores.png"}],
 ["crystal", {"model": "net"}],
 ["picture", "pdf", {"w": 1960, "h": 1960, "dpi": 600, "save": "{name}_crystal.pdf"}],
 ["methods"]]
```

## 5. Look at what you made

Open every picture (or a frame of a video) with your image viewer before you report it:

- the subject fills the frame and nothing is cut off at the edges;
- nothing is left over from an earlier picture (pores in a tiling picture, a section, a lock);
- the legend and scale bar do not cover the structure. Pictures make room for them by shrinking
  the drawing; if that leaves it too small, move the legend (`labels({"legendPos": "bl"})`) or
  turn it off;
- labels are readable at the final size: `fontPt` 7–8 for journals, 14–18 for slides;
- face labels sit inside their faces; colours are told apart (`see("grey")`);
- the size suits its use. **Always pass `dpi` with `w` and `h`**: together they set the physical
  size (`w / dpi` inches), and labels are drawn in points at that size. 1960 px at 600 dpi is an
  8.3 cm column; without `dpi` the Export menu's 144 dpi applies, the same 1960 px is 34.6 cm,
  and 7 pt labels look tiny. Each picture's result has `info` (`widthCm`, `heightCm`, `dpi`,
  `fontPt`, `vector`) to check this;
- a vector PDF/SVG looks like the PNG. Vector shapes cannot show see-through tiles or pores,
  ambient occlusion or shadows, so `picture` embeds an image in the SVG/PDF when the view has
  any of those, unless you pass `vector` (`info.vector` says which it made). PDFs use the
  standard Helvetica font without embedding it; if a journal requires embedded fonts, send the
  PNG or save the PDF again in Illustrator or Inkscape;
- locked views keep one scale for the whole series, so they do not shrink the drawing to make
  room for the legend: place it (`labels({"legendPos": "bl"})`) where the drawing leaves space;
- `methods()` describes the view on screen; `methods({"all": true})` gives one paragraph per
  part open (structure and pores, tiling and windows, crystal), each as last set up;
- tiles with the framework inside: `tiles()` frames the drawing again when what is shown
  changes; if atoms still touch the edge, `view({"fit": true})`. Faces bow outwards by default
  (`bulge` 0.2): for strictly flat faces, `tiles({"bulge": 0})`.

`["screenshot", {"save": "ui.png"}]` saves the whole interface when you need to see what the
app shows.

## 6. Decisions to leave to a person

Say what you did and ask, rather than deciding silently, when:

- the framework is charged and the clean-up removed counter-ions, or would have to;
- `unresolved` is not empty after the clean-up;
- the tiling signature or net differs from what the person expects or what is published;
- the CIF is licensed (CSD/CCDC): keep it in `app/local/` (git ignores it) and do not commit,
  upload or share it, its derived atom positions, or project files that contain it.

## 7. Report

Tell the person, briefly: the files and what each shows; the clean-up edits that matter (and
anything left unresolved); the net and tiling signature if you tiled; and these limits where
they apply:

- crystal shapes are models (BFDH or net-based growth rates), not predictions of a real habit;
- pore diameters are largest empty spheres to van der Waals surfaces (Bondi radii, refined off the
  grid), usually a little smaller than values from other methods;
- window sizes are for a rigid framework in the plane of the tiling's face; flexible linkers can
  let larger molecules through (ZIF-8's 3.3 Å windows admit larger guests). Windows with
  `puckered: true` (ring nodes more than 1 Å off the plane; `pucker` gives how far) are measured
  flat in the ring's mean plane, so their diameter is approximate: say so;
- net names come from matching against RCSR; cite RCSR when a net name appears in a figure;
- the `methods()` paragraph, for their methods section.

## Errors

| Message or symptom | What to do |
|---|---|
| `…: unknown option "x" (did you mean "y"?)`, `… is not one of …` | Fix the call; `help('call')` |
| `…: no structure is open` / `no tiling is open` | Open it first: `openCIF`, `tile()` or `openTiling` |
| `crystal(): no face family {hkl}; this crystal has …` | Use a family from the list (`state()["crystalFamilies"]`) |
| `tile(): … no natural tiling found` | The engine could not tile this net: say so; draw the framework, pores and crystal instead |
| `tile(): the engine's Julia packages are not installed` | Run `scripts/setup.sh` once |
| `tile()` fails: engine not found | Julia on `PATH` or `JULIA=/path/to/julia`; or a ready `*.tiles.json` with `openTiling` |
| A step seems stuck | Watch stderr: long steps print `[mof-tiler] …` progress lines with the time left; no new line for minutes on a step that reported none before means it is stuck |
| A step times out | Large cells are slow: tile first on the command line (SCRIPTING.md, "The engine on its own"), then `openTiling` |
| A blank or tiny picture | `view({"fit": true})`; check `state()["loaded"]` for what is open |
| Page errors printed by the driver | Run `scripts/check.sh`; report the error with the step that caused it |

More in [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).
