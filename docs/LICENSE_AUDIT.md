# Third-party license audit

Checked 2026-12-03 from each project's own LICENSE file or package metadata.
mof-tiler itself is released under the MIT License.

| Component | Role in mof-tiler | License | OK to use? | Obligations |
|---|---|---|---|---|
| Julia | engine runtime, bundled | MIT | Yes | Keep notice |
| PackageCompiler.jl | builds the bundled engine | MIT | Yes | Build tool only |
| CrystalNets.jl 1.2 | CIF → net, net names | MIT | Yes | Keep notice; cite paper |
| CrystalNetsArchive | topology name archive (downloaded by CrystalNets) | MIT | Yes | Keep notice |
| PeriodicGraphs.jl, PeriodicGraphEmbeddings.jl, PeriodicGraphEquilibriumPlacement.jl | periodic graphs, rings | MIT | Yes | Keep notice |
| Chemfiles / Chemfiles.jl | CIF reading | BSD-3-Clause | Yes | Keep notice; no endorsement claims |
| Graphs.jl | graph utilities | BSD-2-Clause | Yes | Keep notice |
| StaticArrays.jl | numerics | MIT | Yes | Keep notice |
| Tauri | desktop app shell | MIT or Apache-2.0 (dual) | Yes | Keep notice |
| three.js | 3D rendering in the app | MIT | Yes | Keep notice |
| three.js post-processing (EffectComposer, GTAOPass and shaders, r170) | ambient occlusion in the app (`app/vendor/post/`) | MIT (three.js) | Yes | Same notice as three.js; GTAOPass patched to skip fat lines and overlays |
| three.js GLTFExporter and USDZExporter (r170), fflate | 3D model export (`app/vendor/`) | MIT (three.js; fflate © Arjun Barrett) | Yes | Unmodified apart from import paths |
| MCP SDKs | agent interface | Apache-2.0 / MIT (in transition) | Yes | Keep notice |
| webGavrog | symmetric embedding + space group (called via Node, fetched at setup) | Apache-2.0 | Yes | Not redistributed in repo; keep LICENSE/NOTICE if bundled in the app |
| Optim.jl | embedding relaxation | MIT | Yes | Keep notice |
| IZA-SC tiling sheets | test expectations only (signature strings) | Not stated | Not redistributed | Cite IZA database |
| webGavrog deps md5, plexus-csp | only if webGavrog code is reused | BSD-3-Clause, MIT | Yes | Keep notices |
| **view3d** (webGavrog's 3D viewer) | — | **No license file** | **No** | Not copied. Rendering is written fresh on three.js. Ask the author if reuse is wanted. |
| Gavrog Java (3dt, Systre) | not bundled; file formats only | Apache-2.0 | Yes | — |
| ToposPro | not bundled; user may import its exported files | Proprietary | Not bundled | Users need their own registered copy |
| RCSR data | net names come via CrystalNets archive; RCSR tilings used only as test expectations (face symbols) | Not stated | Not redistributed | Cite RCSR (Acc. Chem. Res. 2008) |

## Notes

- File formats (`.cgd`, `.ds`, face lists) are not copyrightable; reading and
  writing them needs no permission.
- The natural-tiling rules are a published method (Blatov et al. 2007); this
  project implements them from the paper and cites it.
- The full dependency tree of the bundled engine is regenerated at build time
  into `THIRD_PARTY_NOTICES.txt` so every transitive license ships with the app.
