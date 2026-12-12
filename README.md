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
  drawing, the natural tiling with the framework inside the cages (also in the rounded,
  metallic style of tiling posters), the windows between cages true to size (pore-limiting
  diameters, with pipes to the pores), the predicted crystal shape (and the same shape built
  from cages), and the chemistry of any crystal face.
- **Explores crystal shapes**: a shape diagram of every Wulff shape the face growth rates can
  give, and the rates that give a crystal you measured.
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
[SETTINGS](docs/SETTINGS.md) (every control) · [API](docs/API.md) · [TROUBLESHOOTING](docs/TROUBLESHOOTING.md) ·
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
- **Mac app:** built by the **desktop** workflow, with the engine inside; signed ad hoc, not
  notarized ([DESKTOP.md](docs/DESKTOP.md)).
- **Planned:** an MCP wrapper.

## Acknowledgements

mof-tiler stands on decades of other people's work. It reimplements or calls their methods,
reads their file formats and tests itself against their data. Full citations are in
[docs/REFERENCES.md](docs/REFERENCES.md); please cite them when you publish figures made
with this tool. Naming them here implies no endorsement of mof-tiler by any of them.

**Nets and tilings.** The natural tilings follow the rules of Blatov, Delgado-Friedrichs,
O'Keeffe and Proserpio (*Acta Cryst.* A63, 2007). The pictures this tool aims to make are
those of **3dt**, **Systre** and **webGavrog** by Olaf Delgado-Friedrichs (Gavrog project),
and of **ToposPro** by Vladislav Blatov, Alexander Shevchenko and Davide Proserpio. Michael
O'Keeffe's writing and lectures on nets and tiles, and the **RCSR** database (O'Keeffe,
Peskov, Ramsden and Yaghi), give the nets their names and the tilings to check against.

**Software the engine uses.** **CrystalNets.jl** and **PeriodicGraphs.jl** by Lionel
Zoubritzky and François-Xavier Coudert (topology identification and rings); **webGavrog**
(symmetric embeddings); **Chemfiles** (CIF reading); **Julia** and its packages (Optim.jl,
Graphs.jl, StaticArrays.jl, PackageCompiler.jl).

**Drawing.** **three.js** and its post-processing passes (ambient occlusion after the GTAO
method of Jimenez, Wu, Pesce and Jarabo); element colours from **Jmol**; the colour-blind
safe palette of Okabe and Ito; the colour-vision preview of Machado, Oliveira and Fernandes;
**fflate**; **Tauri** for the desktop app.

**Pores and windows.** The largest included sphere and pore-limiting diameter as defined for
**Zeo++** (Willems, Rycroft, Kazi, Meza and Haranczyk); van der Waals radii of Bondi.

**Crystal shapes.** The law of Bravais and its extension by Friedel, and by Donnay and Harker
(BFDH); the periodic bond chains of Hartman and Perdok; the Wulff construction.

**Data.** The **IZA** Database of Zeolite Structures (Baerlocher, McCusker and the IZA
Structure Commission) for test tilings; the **Crystallography Open Database** (Gražulis et
al.) for the example structures, with thanks to their authors: MOF-5 (Lock et al.), ZIF-8
(De Zitter et al.) and HKUST-1 (Peterson et al.). NU-1301 and its **nun** net (Li, Farha
et al., *Science* 2017) and NU-1000 (Mondloch, Farha, Hupp et al., *JACS* 2013) are the
structures the tool was first built to draw.

## Citing

If you use pictures from this tool, please cite the methods it relies on; see
[docs/REFERENCES.md](docs/REFERENCES.md). The app's **methods** paragraph names them for each
picture. Third-party licences are audited in [docs/LICENSE_AUDIT.md](docs/LICENSE_AUDIT.md).

## License

MIT. Bundled three.js is MIT (see `app/vendor/THREE_LICENSE`). webGavrog (Apache-2.0) is
fetched at setup time, not committed.
