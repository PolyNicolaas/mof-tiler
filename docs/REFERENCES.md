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

## Crystal shape and growth (Crystal mode)

- A. Bravais, *Études cristallographiques* (Gauthier-Villars, Paris, 1866) — the law of
  Bravais: faces of densely populated lattice planes dominate.
- G. Friedel, "Études sur la loi de Bravais", *Bull. Soc. Fr. Minéral.* **30**, 326–455
  (1907). doi:10.3406/bulmi.1907.2820
- J. D. H. Donnay and D. Harker, "A new law of crystal morphology extending the law of
  Bravais", *Am. Mineral.* **22**, 446–467 (1937) — BFDH rates, with the space group's
  absences.
- P. Hartman and W. G. Perdok, "On the relations between structure and morphology of
  crystals. I", *Acta Cryst.* **8**, 49–52 (1955). doi:10.1107/S0365110X55000121 — the
  attachment (links per growth slice) rates.
- G. Wulff, "Zur Frage der Geschwindigkeit des Wachsthums und der Auflösung der
  Krystallflächen", *Z. Kristallogr.* **34**, 449–530 (1901).
  doi:10.1524/zkri.1901.34.1.449 — the shape for given face rates.
- A. A. Chernov, "The kinetics of the growth forms of crystals", *Sov. Phys. Crystallogr.* **7**,
  728–730 (1963) — the steady-state growth shape: face distances proportional to growth rates
  (with F. C. Frank, 1958, the Frank–Chernov condition).

### Shape diagrams (Crystal → Shapes)

The Shapes step draws a *shape diagram*: crystal shapes mapped against the relative growth
rates of the face families. Growth paths walk through what the literature calls the
*attainable region*. The reading list, with what each paper should settle and whether it has
been read, is [SHAPE_DIAGRAM_READING.md](SHAPE_DIAGRAM_READING.md).

- M. Salvalaglio, T. Vetter, M. Mazzotti, M. Parrinello, "Controlling and predicting crystal
  shapes: the case of urea", *Angew. Chem. Int. Ed.* **52**, 13369–13372 (2013).
  doi:10.1002/anie.201304562 — names the shape diagram (habit against relative growth rates).
- R. C. Snyder, M. F. Doherty, "Faceted crystal shape evolution during dissolution or
  growth", *AIChE J.* **53**, 1337–1348 (2007). doi:10.1002/aic.11132 — growing crystals
  tend to a steady-state shape set by the rate ratios.
- M. A. Lovette, M. Muratore, M. F. Doherty, "Crystal shape modification through cycles of
  dissolution and growth: attainable regions and experimental validation", *AIChE J.* **58**,
  1465–1474 (2012). doi:10.1002/aic.12707 — attainable regions.
- M. A. Lovette et al., "Crystal shape engineering", *Ind. Eng. Chem. Res.* **47**,
  9812–9833 (2008). doi:10.1021/ie800900f
- P. Dandekar, Z. B. Kuvadia, M. F. Doherty, "Engineering crystal morphology", *Annu. Rev.
  Mater. Res.* **43**, 359–386 (2013). doi:10.1146/annurev-matsci-071312-121623
- J. Li, C. J. Tilbury, S. H. Kim, M. F. Doherty, "A design aid for crystal growth
  engineering", *Prog. Mater. Sci.* **82**, 1–38 (2016). doi:10.1016/j.pmatsci.2016.03.003
- Z. L. Wang, "Transmission electron microscopy of shape-controlled nanocrystals and their
  assemblies", *J. Phys. Chem. B* **104**, 1153–1175 (2000). doi:10.1021/jp993593c — shapes
  against the {100}/{111} growth-rate ratio.
- Y. Xia, Y. Xiong, B. Lim, S. E. Skrabalak, "Shape-controlled synthesis of metal
  nanocrystals: simple chemistry meets complex physics?", *Angew. Chem. Int. Ed.* **48**,
  60–103 (2009). doi:10.1002/anie.200802248
- E. Ringe, R. P. Van Duyne, L. D. Marks, "Kinetic and thermodynamic modified Wulff
  constructions for twinned nanoparticles", *J. Phys. Chem. C* **117**, 15859–15870 (2013).
  doi:10.1021/jp401566m — the kinetic Wulff construction.
- C. R. Bealing, W. J. Baumgardner, J. J. Choi, T. Hanrath, R. G. Hennig, "Predicting
  nanocrystal shape through consideration of surface–ligand interactions", *ACS Nano* **6**,
  2118–2127 (2012). doi:10.1021/nn3000466
- P. Hartman, P. Bennema, "The attachment energy as a habit controlling factor", *J. Cryst.
  Growth* **49**, 145–156 (1980). doi:10.1016/0022-0248(80)90075-5
- A. R. Roosen, R. P. McCormack, W. C. Carter, "Wulffman: a tool for the calculation and
  display of crystal shapes", *Comput. Mater. Sci.* **11**, 16–26 (1998).
  doi:10.1016/S0927-0256(97)00167-5
- K. Suresh, A. P. Kalenak, A. Sotuyo, A. J. Matzger, "Metal–organic framework (MOF)
  morphology control by design", *Chem. Eur. J.* **28**, e202200334 (2022).
  doi:10.1002/chem.202200334
- K. Suresh, C. A. Carey, A. J. Matzger, "Metal–organic frameworks (MOFs) morphology control:
  recent progress and challenges", *Cryst. Growth Des.* **24**, 2288–2300 (2024).
  doi:10.1021/acs.cgd.3c01339

## Rendering and colour

- J. Jimenez, X.-C. Wu, A. Pesce and A. Jarabo, "Practical Realtime Strategies for Accurate
  Indirect Occlusion", Activision technical memo ATVI-TR-16-01 (2016) — GTAO, the ambient
  occlusion (three.js GTAOPass).
- M. Okabe and K. Ito, "Color Universal Design (CUD): how to make figures and presentations
  that are friendly to colorblind people" (2002, revised 2008), https://jfly.uni-koeln.de/color/
  — the Okabe–Ito palette (Look ▸ Palette).
- Jmol: an open-source Java viewer for chemical structures in 3D, http://www.jmol.org/ —
  element colours.
- three.js, https://threejs.org (MIT).
- J. Bezanson, A. Edelman, S. Karpinski and V. B. Shah, "Julia: A Fresh Approach to
  Numerical Computing", *SIAM Rev.* **59**, 65–98 (2017). doi:10.1137/141000671

## Example structures

- S. Gražulis et al., "Crystallography Open Database (COD): an open-access collection of
  crystal structures and platform for world-wide collaboration", *Nucleic Acids Res.* **40**,
  D420–D427 (2012). doi:10.1093/nar/gkr900
- MOF-5: H. Li, M. Eddaoudi, M. O'Keeffe and O. M. Yaghi, *Nature* **402**, 276–279 (1999),
  doi:10.1038/46248; structure used: N. Lock et al., *J. Phys. Chem. C* **114**, 16181 (2010),
  doi:10.1021/jp103212z (COD 1516287).
- ZIF-8: K. S. Park et al., *PNAS* **103**, 10186–10191 (2006), doi:10.1073/pnas.0602439103;
  structure used: E. De Zitter et al., *CrystEngComm* **26**, 5644–5654 (2024),
  doi:10.1039/d4ce00735b (COD 7249359).
- HKUST-1: S. S.-Y. Chui et al., *Science* **283**, 1148–1150 (1999),
  doi:10.1126/science.283.5405.1148; structure used: V. K. Peterson et al., *Chem. Mater.*
  **26**, 4712 (2014) (COD 4002052).
- NU-1000: J. E. Mondloch et al., "Vapor-Phase Metalation by Atomic Layer Deposition in a
  Metal–Organic Framework", *J. Am. Chem. Soc.* **135**, 10294–10297 (2013).
  doi:10.1021/ja4050828
