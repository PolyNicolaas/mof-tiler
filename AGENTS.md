# Instructions for agents

mof-tiler turns a MOF crystal structure (a CIF) into figures: the framework, its net, the
natural tiling (the cages), the predicted crystal shape and its surfaces. It saves pictures
(PNG, SVG, PDF), one at a time, 3D models (STL, GLB, USDZ) and videos (MP4). It does not
compose multi-panel figures; save each panel as its own picture and leave the layout to the
person.

You drive the same app a person uses. Every button is also a call on `window.mofTilerAPI`, and
`tools/mof_tiler.py` runs those calls in headless Chrome and writes the files. A person's guide
and the full list of calls are in [docs/FIGURES.md](docs/FIGURES.md).

The aim is figures that are good enough to use as they come out. Look at every file you make
before you hand it over.

## Setup

```bash
scripts/setup.sh      # Julia packages and the webGavrog embedder (once)
scripts/check.sh      # the app loads, the driver runs, files are valid (add --engine for Julia)
```

The driver needs Python with Playwright and Chrome or Chromium. Finding a tiling (`tile`) needs
Julia. Everything else runs without Julia. If you only have a tiling file (`*.tiles.json`), use
`openTiling` and skip `tile`.

## The quickest path: a recipe

`tools/recipes/` holds tested step lists for the usual figures. Each one says what it makes
(`about`) and what it needs (`needs`). Fill in the blanks with `--set`:

```bash
python3 tools/mof_tiler.py tools/recipes/cages.json --out figs/ \
    --set cif=$PWD/app/local/UiO-66.cif --set name=UiO-66
```

| Recipe | Makes | Extra settings |
|---|---|---|
| `cages.json` | The cages around one cage, down the 3-fold axis, framework inside (PNG and PDF) | |
| `pores.json` | Framework with its pores and a pore-size legend | `along` (a, b, c or [u,v,w]) |
| `habits.json` | Three predicted crystal shapes, one picture each, all at the same direction and scale | `face`, e.g. `{100}` |
| `surface.json` | The atoms at one crystal face, broken bonds marked | `face`, e.g. `{111}` |
| `overview.json` | Three square pictures with slide-sized labels: framework with pores, cages, crystal built from cages | |
| `model.json` | The cages as STL (one piece, for printing) and GLB (with colours) | |
| `videos.json` | A turntable of the cages and a crystal growth video (MP4, slow: minutes) | |

`name` sets the file names. `face` must be a face family the crystal has; if it does not, the
call fails and names the families it does have. Use a recipe as it is, or copy it and change
steps.

## Your own steps

A step is `[method, arg, …]`. A last argument `{"save": "file"}` writes the returned file.
`{name}`-style blanks are filled from `--set`. Run a file of steps, or pipe them in with `-`:

```bash
python3 tools/mof_tiler.py my_steps.json --out figs/ --set cif=/abs/path/x.cif
```

From Python, `MofTiler` keeps one browser open, so you can look at results between calls:

```python
import sys; sys.path.insert(0, "tools")
from mof_tiler import MofTiler
with MofTiler() as app:
    print(app.call("openCIFUrl", "local/UiO-66.cif"))
    print(app.call("cleanup", "suggested"))
    app.save("picture", "png", {"w": 1600, "h": 1600}, out="figs/check.png")
```

For many CIFs, use `batch` (one browser, a report of what each CIF gave):

```bash
python3 tools/mof_tiler.py batch my_cifs/ steps.json --out figs/ --tile
```

## The standard pipeline

1. **Open.** `openCIF` (absolute paths are read by the driver) or `openCIFUrl` (relative to
   `app/`). Then call `state()` and check that `loaded.structure` is set.
2. **Clean up.** `cleanup("suggested")` keeps the major disorder part, drops low-occupancy atoms
   and loose molecules (solvent), and returns `{edits, unresolved, atoms}`. Hydrogens on
   disordered or half-occupied sites (hydroxyls, water) are kept with their atom unless you pass
   `{"keepH": false}`; whether they are drawn is `atoms({"hydrogens": true})`. Read it:
   - `edits` should be a short list. If it removed a large share of the atoms, look before going
     on.
   - `unresolved` should be empty. If it still lists `disorder`, `partial` or `clash`, the
     structure is not clean enough to tile; say so rather than guessing.
3. **Tile.** `tile()` runs the engine (seconds to a minute, cached after). Check that
   `state().loaded.signature` is set. Large cells can take minutes the first time.
4. **Set up the view.** `mode`, then `view` (`tileAxis: "vertex"` for the 3-fold view of a cubic
   net; `along` for a crystal direction; `ortho: true` for anything with a scale bar or pictures to
   compare; add `lock: true` to keep one scale across a series), `tiles`, `atoms`, `look` and `labels`.
5. **Export.** `picture`, `model`, `video` or `growthVideo`. Add `methods()` text for the
   person to paste into their methods.

## Look at what you made

Open every picture (or a frame of a video) before you report it. Check that:

- the subject fills the frame and nothing is cut off at the edges;
- the legend and scale bar do not cover the structure. Pictures make room for them by shrinking
  the drawing; if that leaves it too small, move the legend (`labels({legendPos})`) or drop it;
- labels are readable at the final size: `fontPt` 7–8 for journal figures, 14–18 for slides;
- face labels sit inside their faces and the colours are told apart; `see("deuter")` and
  `see("grey")` preview colour-blind and greyscale versions;
- the picture size suits its use: `w`, `h` and `dpi` at the final size (a 8.3 cm journal column
  at 600 dpi is about 1960 px wide);
- the vector PDF looks right. Vector output flattens see-through tiles and has no shadows or
  ambient occlusion; for those, use PNG or `{"vector": false}`.

## Decisions to leave to a person

Say what you did and ask, rather than deciding silently, when:

- a framework is charged and the clean-up removed counter-ions or would have to;
- the clean-up left disorder, partial occupancy or clashes unresolved;
- the tiling signature or net differs from what the person expects or what is published;
- the CIF is licensed (CSD/CCDC). Keep such files in `app/local/`, which git ignores, and do not
  commit, upload or share them or the derived atom positions.

State limits plainly in what you hand over:

- Crystal shapes are models (BFDH or net-based growth rates), not predictions of a real habit.
- Pore diameters are largest empty spheres to van der Waals surfaces, good to about ±0.5 Å, and
  usually a little smaller than published values from other methods.
- Net names come from matching against RCSR. Cite RCSR when a net name appears in a figure.

## Troubleshooting

| Problem | What to do |
|---|---|
| `tile()` fails with no engine | Julia must be on `PATH`, or set `JULIA=/path/to/julia`. If it is missing or `scripts/setup.sh` was not run, use a ready `*.tiles.json` with `openTiling`, or ask for the engine to be set up. |
| A step times out | Large cells are slow. Tile first with `engine/bin/moftiler.jl cif file.cif` (cached), then `openTiling`. |
| Page errors in the driver output | Run `scripts/check.sh`; report the error with the step that caused it. |
| `no face family …` | Use one of the families the message lists. |
| A blank or tiny picture | `view({"fit": true})`, and check `state().loaded` for what is actually open. |
| Files differ from the screen | The view is rendered again at the export size; set `w`, `h` and `dpi` to the final size. |
