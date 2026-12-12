# Troubleshooting

## Installing and starting

| Problem | What to do |
|---|---|
| `scripts/serve.sh` prints "tiling engine: not found" | Install Julia 1.10+ and run `scripts/setup.sh`; put `julia` on `PATH` or set `JULIA=/path/to/julia`, then restart the server |
| The page is blank or a button does nothing | Open the browser's developer console for the error; run `scripts/check.sh`, which catches missing files and broken imports |
| `python3 tools/mof_tiler.py help` fails: no module `playwright` | `python3 -m pip install -r tools/requirements.txt` |
| The driver cannot start a browser | Install Chrome or Chromium, set `MOFTILER_CHROME=/path/to/chrome`, or `python3 -m playwright install chromium` |
| `scripts/setup.sh` fails at webGavrog | It needs Node.js 20+ and network access to github.com and npm |
| The Mac app installs but does not start, or says it "is damaged" | [DESKTOP.md](DESKTOP.md), "If the app does not start": clear the quarantine mark, remove `/Users/Shared/mof-tiler`, or start it from Terminal to see why |

## Opening and cleaning up

| Problem | What to do |
|---|---|
| "Could not read this CIF" | The file is not a CIF the reader understands (a missing cell, no atom loop). Open it in Mercury or VESTA and save it as CIF again |
| The clean-up leaves items unresolved | Decide each one in **Clean up** (keep, remove, or select atoms and delete them). Disorder the app cannot pair, and clashes, need a person |
| The clean-up removed counter-ions | In a charged framework they may belong to the structure: **undo** that edit in **Your edits** |
| Hydrogens are missing | Drawing: **Atoms → Show hydrogens** (or **View ▾**). Removed by the clean-up: undo it and apply it again with **Keep hydrogens** on |
| Linkers look cut off at the cell edges | Bonds that leave the shown cells are drawn as half bonds: show more cells (**Size**, or `atoms({"cells": [2, 2, 2]})`) |

## Tilings

| Problem | What to do |
|---|---|
| "no natural tiling found" | The engine could not tile this net (some nets with saddle-shaped rings, e.g. csq and soc, are known gaps; see [STATUS.md](STATUS.md)). Show the framework, pores and crystal instead |
| The net is not the published one | Check the clean-up first (a stray atom or a missing bond changes the net). The **Net** mode shows the net found beside a reference drawing and warns when they differ |
| Finding a tiling takes very long | Large cells can take many minutes the first time; then they are cached. Run it on the command line ([SCRIPTING.md](SCRIPTING.md), "The engine on its own") and open the result |
| A crystal built from cages: "needs a tiling made from this structure" | Find the tiling from the open CIF (not a tiling from another file) |
| **Show the windows** is greyed out | Windows need the tiling found from the open structure (**Tiles → Find the natural tiling** with the CIF open), not a tiling opened from a file |
| The windows are flat discs, not pipes | The tiles touch: lower **Style → Tile scale** (0.75 gives pipes) |
| A window is marked **puckered** | Its ring's nodes lie more than 1 Å off its plane; the size is measured flat in that plane, so treat its Ø as approximate |
| "No necks for …" | No pore was found inside that cage, so there is nothing to join its windows to |

## Pictures

| Problem | What to do |
|---|---|
| The drawing is small in the saved picture | Press **Fit** (it keeps the direction you look from) or a direction button; labels can shrink the drawing to make room: move the legend or make it smaller |
| The scale bar is missing | It needs real lengths: shown for atoms, surfaces and tilings in the crystal frame, not for tilings in the ideal frame. In perspective it is correct only at the centre: use **Orthographic** |
| Labels too big or too small | **Label size** is in points at the final size: 7–8 for a journal column, 14–18 for slides |
| The PDF/SVG looks different from the PNG | Vector files flatten see-through tiles and drop shadows and ambient occlusion: use **Embedded image** for those, or PNG |
| A journal wants embedded fonts | Open the PDF in Illustrator or Inkscape and save it again, or submit the PNG |
| A series of pictures is not at the same scale | Turn on **View ▾ → Lock** before the first picture |
| The picture is turned the wrong way | **View ▾ → Up** (or `view({"up": "c"})`) puts a cell axis up |
| A face-on view of tiles shows the sides of the cages | The faces bow outwards (**Bulge**); set it to 0 for flat faces |
| Pores hide the framework | **Pores → Sphere size** below 1 (0.6) draws them smaller than measured, with **Opacity** 1; the sizes reported do not change |
| Pore colours mix, or do not match the legend | Looking down a cell axis, cavities of different sizes lie behind one another. Look along another direction, or say so in the caption |
| An SVG/PDF of see-through tiles or pores looks muddy | Use **Embedded image** (scripts choose it automatically for such views) |

## Agents and scripts

| Message | What to do |
|---|---|
| `call(): unknown option "x" (did you mean "y"?)` | Fix the option name; `help('call')` lists them |
| `call(): option x "v" is not one of …` | Use one of the listed values |
| `call(): nothing is open` / `no structure is open` / `no tiling is open` | Open what the message names first |
| `crystal(): no face family {hkl}; this crystal has …` | Use a family from the list |
| `error: step N [...] failed: …` | The step list stopped at step N; the rest of the message is the app's |
| `page errors: […]` after a run | An error inside the app: run `scripts/check.sh` and report it with the step that caused it |

Still stuck: run `scripts/check.sh` (it ends with `all checks passed` on a working install)
and include its output, the step or click that fails, and the CIF if you may share it.
