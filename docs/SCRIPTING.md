# Scripting: the driver, steps, recipes and batches

Everything in the app can be run without a person: the same calls the buttons make, from a
list of steps or from Python. This page is the how-to. Every call and option is listed in
[API.md](API.md); agents should read [AGENTS.md](../AGENTS.md) for the workflow.

Setup: [INSTALL.md](INSTALL.md), section 4 (Python with Playwright, and Chrome or Chromium).

## The driver

`tools/mof_tiler.py` starts the app in headless Chrome, runs calls on `window.mofTilerAPI`
and writes the files they return.

```bash
python3 tools/mof_tiler.py help                  # the calls, by group
python3 tools/mof_tiler.py help view             # one call: options, values, defaults, example
python3 tools/mof_tiler.py recipes               # ready-made recipes and what they need
python3 tools/mof_tiler.py pores --set cif=$PWD/app/examples/NU-1000-csq-net.cif --set name=nu1000 --out figs/
python3 tools/mof_tiler.py steps.json --out figs/ [--set key=value ...]
python3 tools/mof_tiler.py - --out figs/ < steps.json
python3 tools/mof_tiler.py batch CIF_DIR steps.json --out figs/ [--tile]
```

It exits with 0 when every step worked and 1 when a step failed, after printing which step
and why.

Long steps report their progress on stderr, at most every 5 s, so a slow step is visibly not
stuck; stdout keeps only the results:

```
[mof-tiler] Recording: frame 6 of 12 (50%) · 6 s · about 6 s left
[mof-tiler] done: Recording: frame 12 of 12 · 14 s
```

`MofTiler(progress=False)` turns these lines off. In the app the same progress shows in the
badge at the bottom of the view: the message, a bar (filled to the known fraction, or a moving
stripe when the length is unknown, as for `tile()`), the time taken and the time left.

## Steps

A step list is JSON: each step is `[call, argument, …]`, exactly the call's arguments as in
[API.md](API.md). Two additions:

- a last item `{"save": "file name"}` writes the file the call returns (`picture`, `model`,
  `video`, `growthVideo`, `project.save`) into `--out`; other options can sit beside it:
  `["picture", "png", {"w": 1960, "h": 1960, "dpi": 600, "save": "x.png"}]`;
- `["screenshot", {"save": "ui.png"}]` saves the whole interface (useful to see what the app
  shows).

`{name}`-style blanks anywhere in the steps are filled from `--set name=value`.

This example runs on files that come with mof-tiler:

<!-- run: SCRIPTING example 1 -->
```json
[["openTiling", "examples/nun.json"],
 ["tiles", {"shells": 1}],
 ["view", {"tileAxis": "vertex", "ortho": true}],
 ["labels", {"legend": true, "fontPt": 8}],
 ["picture", "png", {"w": 1600, "h": 1600, "dpi": 300, "save": "nun_cages.png"}],
 ["picture", "pdf", {"w": 1600, "h": 1600, "dpi": 300, "save": "nun_cages.pdf"}],
 ["openCIF", "{cif}"],
 ["cleanup", "suggested"],
 ["atoms", {"cells": [1, 1, 2]}],
 ["pores", {"show": true}],
 ["view", {"along": "c", "ortho": true}],
 ["picture", "png", {"w": 1600, "h": 1600, "dpi": 300, "save": "nu1000_pores.png"}],
 ["crystal", {"model": "bfdh"}],
 ["labels", {"faces": true}],
 ["picture", "svg", {"w": 1600, "h": 1600, "dpi": 300, "save": "nu1000_crystal.svg"}],
 ["methods"]]
```

Saved as `steps.json`, run it with
`python3 tools/mof_tiler.py steps.json --out figs/ --set cif=$PWD/app/examples/NU-1000-csq-net.cif`.

Paths: absolute paths to CIFs, tilings and project files are read by the driver and passed in.
Other paths are relative to `app/` (so `local/my.cif` is `app/local/my.cif`, the folder git
ignores, for CIFs you may not share).

When a step fails, the run stops and the app says why, for example:

```
error: step 9 ["atoms", {"style": "ballstik"}] failed: atoms(): option style "ballstik" is not one of "ballstick", "stick", "spacefill".
```

## Recipes

`tools/recipes/*.json` are tested step lists for the usual pictures:
`{"about": what it makes, "needs": {blank: default or null}, "steps": [...]}`. A blank whose
default is `null` must be given with `--set`. Run one by name or by file:

```bash
python3 tools/mof_tiler.py cages --set cif=/abs/MOF.cif --set name=MOF --out figs/
python3 tools/mof_tiler.py tools/recipes/habits.json --set cif=/abs/MOF.cif --set face={111}
```

| Recipe | Makes |
|---|---|
| `cages` | The cages around one cage, down the 3-fold axis, framework inside (PNG and PDF) |
| `pores` | Framework with its pores and a pore-size legend |
| `habits` | Three predicted crystal shapes, one picture each, same direction and scale |
| `surface` | The atoms at one crystal face, broken bonds marked |
| `overview` | Three square slide pictures: framework with pores, cages, crystal built from cages |
| `model` | The cages as STL (one piece, for printing) and GLB (with colours) |
| `videos` | A turntable of the cages and a crystal growth video (slow: minutes) |

`cages`, `overview`, `model` and `videos` find the tiling, so they need Julia. To make a new
recipe, copy one and change its steps; `scripts/check.sh` checks that every recipe parses.

## Python

One browser for many calls, so you can look at results between them:

```python
import sys; sys.path.insert(0, "tools")
from mof_tiler import MofTiler, ApiError, StepError

with MofTiler() as app:                                # starts the app (and its engine server)
    print(app.call("openCIF", "/abs/path/MOF.cif")["structure"])
    done = app.call("cleanup", "suggested")
    if done["unresolved"]:
        raise SystemExit(f"needs a person: {done['unresolved']}")
    app.call("view", {"along": "c", "ortho": True})
    app.save("picture", "png", {"w": 1960, "h": 1960, "dpi": 600}, out="figs/mof.png")
    try:
        app.call("crystal", {"rates": {"{999}": 0.5}})
    except ApiError as e:
        print(e)                                       # crystal(): no face family {999}; this crystal has ...
    app.run([["methods"]])                             # step lists work here too
```

- `call(name, *args)` returns the call's data; `save(name, *args, out=path)` writes a returned
  file; `write(result, path)` writes one you already have; `run(steps, out_dir)` runs steps.
- `ApiError` is a call the app refused, with its message; `StepError` a failed step in `run`.
- `app.page` is the Playwright page (for `app.page.screenshot(path=...)`), `app.errors` the
  page's own errors (should stay empty).
- `MofTiler(width=1400, height=1000)` sets the window size: pictures narrower or wider than
  the window are framed for their own shape.

## Batch: a series of CIFs

```bash
python3 tools/mof_tiler.py batch my_cifs/ steps.json --out figs/ --tile
```

`steps.json` has `before`, `each` and `after` lists (or is just the `each` list). In `each`,
`{cif}` is the CIF's absolute path, `{name}` its name and `{tiles}` its tiling (with `--tile`
the engine makes each tiling first; tilings are cached). A CIF that fails is reported and
skipped; `figs/batch_report.tsv` lists every CIF with its tiling signature and its files.

```json
{"before": [["labels", {"legend": true, "scale": true}]],
 "each":   [["openCIF", "{cif}"], ["cleanup", "suggested"],
            ["pores", {"show": true}], ["view", {"along": "c", "ortho": true}],
            ["picture", "png", {"w": 1200, "h": 1200, "save": "{name}_pores.png"}],
            ["openTiling", "{tiles}"], ["view", {"tileAxis": "vertex", "ortho": true}],
            ["picture", "pdf", {"w": 1200, "h": 1200, "save": "{name}_tiling.pdf"}]]}
```

For a matched series (same direction and scale), put `["view", {"along": "c", "ortho": true,
"lock": true}]` after the first structure.

## The engine on its own

The app's `tile()` runs the engine for you. To make tilings ahead of time (large cells, or a
machine without the app):

```bash
julia --project=engine engine/bin/moftiler.jl cif FILE.cif [--out F.tiles.json] [--clustering SingleNodes] [--depth 7]
julia --project=engine engine/bin/moftiler.jl net NAME [--out scene.json] [--cgd tiling.cgd] [--depth 7] [--relaxed]
```

`cif` writes `FILE.tiles.json` beside the CIF (open it with `openTiling` or **File → Open
tiling**); `net` takes an RCSR or IZA name (nun, mtn, FAU) and can also write a 3dt `.cgd`
tiling. Results are cached in `$MOFTILER_CACHE` or `~/.cache/mof-tiler`: `--refresh`
recomputes, `--no-cache` skips the cache.

## In a browser console

The page itself has the API: open the app, then in the developer console
`await mofTilerAPI.view({along: 'c', ortho: true})`, `mofTilerAPI.help('picture')`. Files come
back as `{name, type, bytes, base64}`.
