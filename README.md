# mof-tiler

Pictures of metal–organic frameworks for papers and slides, from a CIF: the framework, its
pores, its net, its natural tiling (the cages, in the style of the O'Keeffe /
Delgado-Friedrichs 3dt pictures), the predicted crystal shape and the atoms at a crystal face.
Built entirely from open-source parts.

![NU-1301 (nun net), natural tiling viewed down a 3-fold axis](docs/img/nun-3fold.png)

*NU-1301's net **nun**: the dodecahedral [10¹²] cavity (green) with prisms, cuboctahedral
cages and the larger cavities around it. Rendered by mof-tiler.*

## What it does

- **Opens any CIF** and cleans it up with you: disorder, partial occupancy, clashes and
  solvent are listed, a suggested clean-up handles the usual cases, every edit can be undone.
- **Draws** the structure, its pores (largest empty spheres), its net beside a reference
  drawing, the natural tiling with the framework inside the cages, the predicted crystal
  shape (and the same shape built from cages), and the chemistry of any crystal face.
- **Saves one picture at a time**, sized for journal columns or slides: PNG, or SVG and PDF
  with real vector shapes; legends, face indices, scale bars and axes drawn for you;
  orthographic views and a view lock for matched series. Also 3D models (STL, GLB, USDZ),
  turntable and growth videos (MP4), and project files that reopen everything.
- **Can be driven by scripts and AI agents**: every button is a checked API call, with a
  headless driver, ready-made recipes and batch runs over a folder of CIFs.

## Quick start

**On a Mac:** download the app (`mof-tiler-…-arm64.dmg`) from
[Releases](https://github.com/PolyNicolaas/mof-tiler/releases) and drag it to Applications;
the tiling engine is built in ([DESKTOP](docs/DESKTOP.md)). **From the code**, anywhere:

```bash
git clone https://github.com/PolyNicolaas/mof-tiler.git && cd mof-tiler
scripts/serve.sh                  # the app: open http://localhost:8000
scripts/setup.sh                  # once, for tilings (needs Julia 1.10+ and Node.js 20+)
```

In the app: **Structure → Open** a CIF, **Clean up**, then **Tiles → Find the natural
tiling**, and **Export ▾** a picture. From a script:

```bash
python3 -m pip install -r tools/requirements.txt
python3 tools/mof_tiler.py pores --set cif=$PWD/app/examples/NU-1000-csq-net.cif --set name=nu1000 --out figs/
```

## Documentation

[docs/README.md](docs/README.md) lists everything. The main pages:
[INSTALL](docs/INSTALL.md) · [DESKTOP](docs/DESKTOP.md) (the Mac app) · [GUIDE](docs/GUIDE.md) (making pictures) ·
[SCRIPTING](docs/SCRIPTING.md) · [AGENTS](AGENTS.md) (for AI agents) ·
[API](docs/API.md) · [TROUBLESHOOTING](docs/TROUBLESHOOTING.md) ·
[DEVELOPING](docs/DEVELOPING.md)

## Status

A working prototype.

- **Natural tilings:** reference nets pass (pcu, dia, sod, srs, fcu, lta, fau, mtn, cds, nun).
  On 84 published MOF/ZIF CIFs, every zeolite-type ZIF tiled from its real crystal matches the
  IZA tiling ([VALIDATION.md](docs/VALIDATION.md)); results against the IZA database are in
  [STATUS.md](docs/STATUS.md). Rule (e) ("modified natural tilings") is not implemented, and
  some nets with saddle-shaped rings (csq, soc) are not tiled yet.
- **Engine:** tiles a cleaned CIF in the crystal's own frame, so the app can draw the atoms
  inside the cages (cleaned UiO-66: **fcu**, octahedral + tetrahedral cages). Nets can also be
  given by RCSR or IZA name.
- **Planned:** a macOS desktop app and an MCP wrapper.

## Citing

If you use pictures from this tool, please cite the methods it relies on; see
[docs/REFERENCES.md](docs/REFERENCES.md). The app's **methods** paragraph names them for each
picture. Third-party licences are audited in [docs/LICENSE_AUDIT.md](docs/LICENSE_AUDIT.md).

## License

MIT. Bundled three.js is MIT (see `app/vendor/THREE_LICENSE`). webGavrog (Apache-2.0) is
fetched at setup time, not committed.
