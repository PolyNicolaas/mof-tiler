# References

Please cite the works below when you publish figures made with mof-tiler.
The first two groups are required by the methods the tool implements or calls.

## Topology identification (CIF → net)

- L. Zoubritzky and F.-X. Coudert, "CrystalNets.jl: Identification of Crystal
  Topologies", *SciPost Chem.* **1**, 005 (2022).
  doi:10.21468/SciPostChem.1.2.005
- L. Zoubritzky and F.-X. Coudert, CrystalNets.jl software,
  https://github.com/coudertlab/CrystalNets.jl (MIT).
- G. Fraux et al., Chemfiles: a library for reading and writing chemistry
  files, https://chemfiles.org (BSD-3-Clause). Used by CrystalNets.jl to read CIFs.

## Natural tilings (net → tiles)

- V. A. Blatov, O. Delgado-Friedrichs, M. O'Keeffe and D. M. Proserpio,
  "Three-periodic nets and tilings: natural tilings for nets",
  *Acta Cryst.* **A63**, 418–425 (2007). doi:10.1107/S0108767307038287
  — the rules this tool implements.
- O. Delgado-Friedrichs and M. O'Keeffe, "Identification of and symmetry
  computation for crystal nets", *Acta Cryst.* **A59**, 351–360 (2003).
  doi:10.1107/S0108767303012017 — Systre; basis of net identification.
- O. Delgado-Friedrichs, M. O'Keeffe, D. M. Proserpio and M. M. J. Treacy,
  "Three-periodic nets, tilings and surfaces. A short review and new results",
  *Acta Cryst.* **A79**, 192–202 (2023). doi:10.1107/S2053273323000414
- O. Delgado-Friedrichs, "Data structures and algorithms for tilings I",
  *Theor. Comput. Sci.* **303**, 431–445 (2003). doi:10.1016/S0304-3975(02)00500-5 — D-symbols used by 3dt / webGavrog.
- PeriodicGraphs.jl (ring and strong-ring enumeration), L. Zoubritzky,
  https://github.com/Liozou/PeriodicGraphs.jl (MIT).

## Reference data and naming

- M. O'Keeffe, M. A. Peskov, S. J. Ramsden and O. M. Yaghi,
  "The Reticular Chemistry Structure Resource (RCSR) database of, and symbols
  for, crystal nets", *Acc. Chem. Res.* **41**, 1782–1789 (2008).
  doi:10.1021/ar800124u — net names (e.g. **mtn**, **pcu**) reported by CrystalNets.jl.
- M. O'Keeffe, "Nets, tiles, and metal-organic frameworks",
  *APL Mater.* **2**, 124106 (2014). doi:10.1063/1.4901292
- M. O'Keeffe, "Nets and Tiling" (lecture slides),
  https://yaghi.berkeley.edu/research-news/MOK-tiling.pdf

## Prior tools this project follows (not bundled)

- 3dt and Systre (Gavrog), O. Delgado-Friedrichs, http://gavrog.org,
  https://github.com/odf/gavrog (Apache-2.0).
- webGavrog, O. Delgado-Friedrichs, https://github.com/odf/webGavrog (Apache-2.0).
- ToposPro, V. A. Blatov, A. P. Shevchenko and D. M. Proserpio,
  "Applied topological analysis of crystal structures with the program package
  ToposPro", *Cryst. Growth Des.* **14**, 3576–3586 (2014). doi:10.1021/cg500498k
  — proprietary; mof-tiler can import tilings you export from it but does not
  include or call it.

## Validation data

- Ch. Baerlocher, L. B. McCusker and the IZA Structure Commission, Database of Zeolite
  Structures, https://www.iza-structure.org/databases/ — natural-tiling signatures of
  zeolite frameworks used as test expectations (`engine/test/iza_expected.json`).
- P. Li, N. A. Vermeulen, C. D. Malliakas, D. A. Gómez-Gualdrón, A. J. Howarth, B. L. Mehdi,
  A. Dohnálková, N. D. Browning, M. O'Keeffe and O. K. Farha, "Bottom-up construction of a
  superstructure in a porous uranium-organic crystal", *Science* **356**, 624–627 (2017).
  doi:10.1126/science.aam7851 — NU-1301 and the **nun** net (example and test case).

## Figure tools

- G. M. Machado, M. M. Oliveira and L. A. F. Fernandes, "A physiologically-based model for
  simulation of color vision deficiency", *IEEE Trans. Vis. Comput. Graph.* **15**, 1291–1298
  (2009). doi:10.1109/TVCG.2009.113 — the colour-vision preview (View ▸ Check colours as).
- T. F. Willems, C. H. Rycroft, M. Kazi, J. C. Meza and M. Haranczyk, "Algorithms and tools
  for high-throughput geometry-based analysis of crystalline porous materials", *Microporous
  Mesoporous Mater.* **149**, 134–141 (2012) — Zeo++; the "largest included sphere" (Di) that
  the Pores step reports (computed here on a grid, not with Zeo++).
- A. Bondi, "van der Waals volumes and radii", *J. Phys. Chem.* **68**, 441–451 (1964).
  doi:10.1021/j100785a001 — van der Waals radii for the pore search.
