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
| `app/` | static web viewer | draws tilings with per-type colours, cluster shells, front cut, 3-fold/face views, PNG export; the same page is used headlessly |

## Status

Early, working prototype.

- **Natural tilings:** reference nets pass (pcu, dia, sod, srs, fcu, lta, fau, mtn, cds, nun);
  see `engine/test/runtests.jl`. A full check against the IZA zeolite tiling database is in
  `engine/test/run_iza.jl`; current results are in [docs/STATUS.md](docs/STATUS.md).
  Rule (e) ("modified natural tilings") is not implemented yet.
- **Input:** nets by RCSR/IZA name from the CrystalNets.jl archive. CIF input (MOF → net via
  CrystalNets.jl clustering) is next.
- **App:** browser viewer works; the macOS desktop app (Tauri) and the agent interface (MCP)
  are planned.

## Quick start

```bash
scripts/setup.sh                                   # Julia packages + webGavrog embedder
julia --project=engine engine/bin/moftiler.jl net nun --out app/examples/nun.json --cgd nun.cgd
cd app && python3 -m http.server 8000              # then open http://localhost:8000
```

In the viewer, load the scene, pick the centre tile type, number of shells, colours, and
**View → 3-fold**, then export a PNG. For scripted figures:

```bash
python3 engine/test/render.py app examples/nun.json out.png \
  '{"centerType":1,"shells":2,"cutFront":true,"view":"vertex"}' 1000
```

## Citing

If you use figures from this tool, please cite the methods it relies on; see
[docs/REFERENCES.md](docs/REFERENCES.md). Third-party licenses are audited in
[docs/LICENSE_AUDIT.md](docs/LICENSE_AUDIT.md).

## License

MIT. Bundled three.js is MIT (see `app/vendor/THREE_LICENSE`). webGavrog (Apache-2.0) is
fetched at setup time, not committed.
