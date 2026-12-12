# Developing mof-tiler

How the code is laid out, how the parts talk to each other, and what to check before you push.
For using the app see [GUIDE.md](GUIDE.md); for driving it, [SCRIPTING.md](SCRIPTING.md).

## The pipeline

```
CIF ──► app: read, expand symmetry, find bonds, clean up ──► cleaned structure
          │                                                     │
          │                     tools/server.py ──► engine (Julia): net (CrystalNets.jl) ──►
          │                                         symmetric embedding (webGavrog) ──►
          │                                         natural tiling ──► *.tiles.json (cached)
          ▼                                                     │
   viewer (three.js): atoms · net · tiles · crystal shape · surface ◄┘
          │
          ▼
   PNG · SVG · PDF · STL · GLB · USDZ · MP4 · project file
```

The **engine** (`engine/`, Julia) finds natural tilings by the rules of Blatov,
Delgado-Friedrichs, O'Keeffe and Proserpio (2007). The **app** (`app/`, plain ES modules,
no build step) does everything else in the browser. `tools/server.py` serves the app and runs
the engine for it; `tools/mof_tiler.py` drives the app headlessly.

## The app

| File | What it does |
|---|---|
| `index.html`, `css/app.css` | The page: header with the four modes, step rail, settings panel, toolbars |
| `app.js` | Loads `ui/*.js` in order; nothing else |
| `structure.js` | CIF reading, symmetry expansion, bonds, disorder/occupancy/clash/fragment issues, the framework core and what a deletion would cut (`core`, `deletionImpact`), edits with undo, the suggested clean-up |
| `viewer.js` | The one three.js view: camera (perspective/orthographic), framing, lock, sections, depth cues, rendering pictures at any size |
| `atomsView.js`, `netView.js`, `meshes.js` | Drawing atoms, nets and shared pieces (instanced balls and sticks, cell box) |
| `tileMesh.js` | One tile as triangles and outlines (shrunk, bowed faces), for the cluster and the tile shelf |
| `morphology.js`, `growth.js`, `surface.js` | Face families and Wulff shapes; growth videos; a slab cut along (hkl) |
| `pores.js` | Largest empty spheres on a grid |
| `apertures.js` | The windows between cages: each shared face's free opening in its plane, its pore-limiting diameter, spans, area, pucker, node-to-node spans and lattice plane |
| `vec3.js`, `pointIndex.js` | Small vector and 3×3 matrix helpers on plain arrays; a spatial hash for finding points (atoms, face centres) near a place, periodic or not |
| `look.js` | Finishes, backgrounds, palettes, lighting: one shared look for every mode |
| `annotate.js` | Labels as shapes: legend, face indices, scale bar, axes; making room for them |
| `vector.js` | The view as flat shapes, and the SVG and PDF writers |
| `export3d.js` | STL, GLB and USDZ from what is drawn (closed solids) |
| `elements.js`, `worker.js` | Element data; CIF reading off the main thread |
| `ui/core.js` | Shared state `S`, the viewer `v`, messages, the busy badge, file output |
| `ui/modes.js` | Modes, steps and the settings panel |
| `ui/atoms.js`, `ui/tiles.js`, `ui/crystal.js` | The Structure, Net/Tiles and Crystal modes |
| `ui/apertures.js` | The Apertures step: the window list, pipes or free area, necks to the pores |
| `ui/shapes.js` | The Shapes page: the shape diagram (Wulff shapes over face rates), fitting rates to a measured crystal |
| `ui/shelf.js` | The tile shelf in Tiles mode: a picture of each kind of tile, selecting a kind, one of each packed |
| `ui/image.js`, `ui/labels.js`, `ui/viewTools.js`, `ui/lookPanel.js` | Toolbar, Export menu, labels and saving, view tools and videos, Look |
| `ui/project.js`, `ui/methods.js`, `ui/start.js` | Project files, the methods paragraph, start-up options (`?cif=`, `?scene=`) |
| `ui/apiSpec.js` | **The description of every API call** (plain data) |
| `ui/api.js` | `window.mofTilerAPI`: the calls, checked against `apiSpec.js` |
| `vendor/` | three.js r170 and its add-ons (some patched; see [LICENSE_AUDIT.md](LICENSE_AUDIT.md)) |

Conventions:

- Every button is also an API call that goes through the same code: the API sets the
  controls and calls the same handlers, so the app and scripts cannot drift apart.
- Slow work runs inside `withBusy(...)` (a progress badge); API calls wait for it (`idle()`).
- One look (`look.js`) is shared by every mode, so atoms, tiles and crystals match on a slide.
- Saved pictures are rendered again at their own size (`viewer.renderImage`,
  `viewer.withOutputCamera`), never scaled from the screen.

## The API: adding or changing a call

1. Write the call in `ui/api.js` (it should set the same controls a person would).
2. Describe it in `ui/apiSpec.js`: arguments, options with type, allowed values and default,
   what must be open (`needs`), what it returns, and an example step.
3. `node tools/gen_api_docs.mjs` rewrites [API.md](API.md) (never edit that file by hand).
4. Add a step that makes the call to the tour in `tools/check_api.py`.

`scripts/check.sh` fails if a call has no description, a description has no call, an example
fails its own checks, the tour misses a call or `docs/API.md` is out of date.

A control added to or changed in `index.html` appears in [SETTINGS.md](SETTINGS.md) after
`python3 tools/gen_settings_docs.py`; give it a `title` (its tooltip) or a hint beneath it so
the reference explains it, and say in [GUIDE.md](GUIDE.md) how it fits with the rest.

## The engine

| File | What it does |
|---|---|
| `engine/bin/moftiler.jl` | Command line (`cif`, `net`) and the cache |
| `src/CrystalInput.jl` | A cleaned CIF to a net with CrystalNets.jl, kept in the crystal's frame |
| `src/Embedding.jl`, `src/SymmetricEmbedding.jl` | Embeddings; the symmetric one through webGavrog (`engine/js/embedJson.js`) |
| `src/NaturalTiling.jl` | Rings, strong rings, faces and tiles: the natural tiling |
| `src/Export.jl` | Scenes for the app (`*.tiles.json`) and 3dt `.cgd` tilings |

Tests: `engine/test/runtests.jl` (reference nets), `run_iza.jl` (IZA zeolites; results in
[STATUS.md](STATUS.md)), `validate_mofs.jl` (published MOFs; [VALIDATION.md](VALIDATION.md)).

## Checks

```bash
scripts/check.sh            # ~3 min: app files, CIF reading, API reference in step, recipes,
                            #   a headless run, every API call, the docs' links and examples
scripts/check.sh --engine   # also tile() on a test structure and the reference nets (~15 min)
```

| Check | What it guards |
|---|---|
| `tools/check_app.mjs` | Every module parses and every import resolves (catches moved files) |
| `engine/test/test_structure.mjs` | CIF reading on the examples |
| `engine/test/test_cleanup.mjs` | The suggested clean-up leaves nothing unresolved and matches each example CIF's own formula |
| `tools/gen_api_docs.mjs --check` | `docs/API.md` matches `apiSpec.js` |
| `tools/gen_settings_docs.py --check` | `docs/SETTINGS.md` matches the controls in `index.html` |
| `tools/check_morphology.mjs`, `tools/check_habits.py` | Wulff shapes against Wang (2000)'s cube–cuboctahedron–octahedron thresholds; the net model gives MOF-5 cubes, HKUST-1 octahedra and ZIF-8 rhombic dodecahedra |
| `tools/check_apertures.mjs` | A puckered window measures the same whichever node its face lists first |
| `tools/mof_tiler.py tools/smoke.json` | A headless run that saves every kind of file |
| `tools/check_api.py` | The API against its description, and a tour of every call |
| `tools/check_docs.py` | Links in the docs resolve; examples marked `<!-- run: … -->` run |
| `tools/check_ui.py` | Clicks through the interface as a person would: opens a CIF with the Open step, cleans it up, finds the tiling (with `--engine`), then works every control of every panel in every mode and each menu item, and reports page errors, console errors and error messages. Screenshots of each panel go to `--out`. `scripts/check.sh --ui` runs it |

CI (`.github/workflows/check.yml`) runs `scripts/check.sh` and the engine tests on every push.
Pictures from the CI run are kept as an artifact.

To try the interface by hand while you work: `scripts/serve.sh`, then reload the page after
each change (no build step). `?cif=examples/NU-1000-csq-net.cif` or `?scene=examples/nun.json`
in the address opens a file at start.

## Rules for this repository

- Do not commit licensed CIFs (CSD/CCDC). Keep them in `app/local/`, which git ignores.
  Examples in `app/examples/` must be free to share (`toy-pcu.cif` is made up for tests).
- Store only derived RCSR signatures (`docs/library/`) and cite RCSR.
- Do not copy code from webGavrog's viewer; webGavrog is fetched at setup, not committed.
- Keep documentation in step: when you change what a person or an agent does, change
  [GUIDE.md](GUIDE.md) or [AGENTS.md](../AGENTS.md) in the same commit.
