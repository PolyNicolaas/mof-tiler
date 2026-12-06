# Install

mof-tiler has two parts. The **app** is a web page that draws everything and saves the
pictures; it needs only a browser and Python. The **engine** finds natural tilings; it needs
Julia. You can draw structures, pores, crystal shapes and surfaces without the engine, and
open tilings someone else made.

| You want to | You need |
|---|---|
| Draw structures, pores, crystal shapes, surfaces; save pictures, models, videos | Python 3.9+, a recent Chrome, Edge, Firefox or Safari |
| Find natural tilings (Tiles → Find the natural tiling, `tile()`) | also Julia 1.10+ and Node.js 20+ (for setup) |
| Drive the app from scripts or an agent (`tools/mof_tiler.py`) | also Playwright for Python and Chrome or Chromium |
| Run the checks (`scripts/check.sh`) | also Node.js 20+ |

## 1. Get the code

```bash
git clone https://github.com/PolyNicolaas/mof-tiler.git
cd mof-tiler
```

## 2. The app

```bash
scripts/serve.sh                 # then open http://localhost:8000
```

`PORT=8100 scripts/serve.sh` uses another port. The first line the server prints says whether
it found the tiling engine.

## 3. The engine (for tilings)

Install [Julia](https://julialang.org/downloads/) 1.10 or newer (`juliaup` is the easy way) and
[Node.js](https://nodejs.org/) 20 or newer, then once:

```bash
scripts/setup.sh                 # Julia packages and the webGavrog embedder (a few minutes)
```

It installs the Julia packages of `engine/` and clones webGavrog into `vendor/webGavrog`
(ignored by git), with a small patch and its npm packages. Run it again after updating
mof-tiler.

The server finds Julia on `PATH`, or set `JULIA=/path/to/julia`. Restart `scripts/serve.sh`
after installing it. Test the engine on its own:

```bash
julia --project=engine engine/bin/moftiler.jl net pcu --out /tmp/pcu.json   # a tiling by net name
julia --project=engine engine/bin/moftiler.jl cif app/examples/toy-pcu.cif  # writes toy-pcu.tiles.json beside it
```

Finished tilings are cached in `~/.cache/mof-tiler` (or `$MOFTILER_CACHE`), so a tiling that
took minutes opens at once the next time.

## 4. The driver (for scripts and agents)

```bash
python3 -m pip install -r tools/requirements.txt      # Playwright
python3 tools/mof_tiler.py help                        # should print the list of calls
```

The driver uses an installed Chrome or Chromium (Linux, macOS and Windows locations are
checked; `MOFTILER_CHROME=/path/to/chrome` overrides). Without one, install Playwright's:
`python3 -m playwright install chromium`.

## 5. Check the install

```bash
scripts/check.sh                 # the app, the docs, every API call (~3 minutes)
scripts/check.sh --engine        # also tilings with Julia (~15 minutes)
```

It ends with `all checks passed`. Pictures it made are in `/tmp/mof-tiler-check`.

## Your own CIFs

Put CIFs you may not share (for example from the CSD) in `app/local/`. Git ignores that
folder, so they are never committed. The app opens any CIF from your computer (File → Open);
the driver takes absolute paths.

Next: [GUIDE.md](GUIDE.md) for making pictures, [AGENTS.md](../AGENTS.md) for agents.
