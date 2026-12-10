<!-- Reading list for the Crystal → Shapes step. Short form of each paper is in REFERENCES.md. -->
# Shape diagrams: reading list

**Crystal → Shapes** draws a *shape diagram*: crystal shapes (kinetic Wulff shapes) mapped
against the relative growth rates of the face families. A shift-click growth path walks through
the shapes reachable by changing the rates during growth, which the literature calls an
*attainable region*. This page lists the work that came before us, what we hope each paper
settles, and whether we have read it in full yet.

Status: **to read** = known only from its abstract and journal record; **read** = full text
checked, with notes below the entry. Every DOI here was checked against Crossref (December 2026).

Drop the PDFs in `docs/papers/`. That folder is git-ignored: the papers are copyrighted, so
keep them local and only commit the notes.

## The idea itself

| Status | Paper | What it should settle for us |
|---|---|---|
| to read | M. Salvalaglio, T. Vetter, M. Mazzotti, M. Parrinello, "Controlling and predicting crystal shapes: the case of urea", *Angew. Chem. Int. Ed.* **52**, 13369–13372 (2013). [doi:10.1002/anie.201304562](https://doi.org/10.1002/anie.201304562) | Introduces the name *shape diagram*: habit against relative growth rates. Check its axes (rate ratios? log scale?), how it draws the borders between habits, and how it places measured crystals on it. This is the closest match to our map. |
| to read | R. C. Snyder, M. F. Doherty, "Faceted crystal shape evolution during dissolution or growth", *AIChE J.* **53**, 1337–1348 (2007). [doi:10.1002/aic.11132](https://doi.org/10.1002/aic.11132) | Growing crystals tend to a *steady-state shape* set by the rate ratios. Check this justifies drawing one shape per point, and what it says about faces that grow out. |
| to read | M. A. Lovette, M. Muratore, M. F. Doherty, "Crystal shape modification through cycles of dissolution and growth: attainable regions and experimental validation", *AIChE J.* **58**, 1465–1474 (2012). [doi:10.1002/aic.12707](https://doi.org/10.1002/aic.12707) | The *attainable region*: which shapes changing conditions over time can reach. Compare with our growth paths (rates changing from a start point to an end point). |
| to read | M. A. Lovette, A. R. Browning, D. W. Griffin, J. P. Sizemore, R. C. Snyder, M. F. Doherty, "Crystal shape engineering", *Ind. Eng. Chem. Res.* **47**, 9812–9833 (2008). [doi:10.1021/ie800900f](https://doi.org/10.1021/ie800900f) | The overall method (rates from structure, then shape), and any maps of shape against rates. |

## Reviews

| Status | Paper | What it should settle for us |
|---|---|---|
| to read | P. Dandekar, Z. B. Kuvadia, M. F. Doherty, "Engineering crystal morphology", *Annu. Rev. Mater. Res.* **43**, 359–386 (2013). [doi:10.1146/annurev-matsci-071312-121623](https://doi.org/10.1146/annurev-matsci-071312-121623) | The state of the field and its vocabulary. |
| to read | J. Li, C. J. Tilbury, S. H. Kim, M. F. Doherty, "A design aid for crystal growth engineering", *Prog. Mater. Sci.* **82**, 1–38 (2016). [doi:10.1016/j.pmatsci.2016.03.003](https://doi.org/10.1016/j.pmatsci.2016.03.003) | Whether a "design aid" like our map has been built before, and how it is presented. |

## Nanocrystals: the same idea, one rate ratio at a time

| Status | Paper | What it should settle for us |
|---|---|---|
| to read | Z. L. Wang, "Transmission electron microscopy of shape-controlled nanocrystals and their assemblies", *J. Phys. Chem. B* **104**, 1153–1175 (2000). [doi:10.1021/jp993593c](https://doi.org/10.1021/jp993593c) | The classic cube → cuboctahedron → octahedron series against R = rate{100}/rate{111}. Our map with {100} and {111} on the axes should match it. |
| to read | Y. Xia, Y. Xiong, B. Lim, S. E. Skrabalak, "Shape-controlled synthesis of metal nanocrystals: simple chemistry meets complex physics?", *Angew. Chem. Int. Ed.* **48**, 60–103 (2009). [doi:10.1002/anie.200802248](https://doi.org/10.1002/anie.200802248) | How capping agents and additives shift the rate ratio in practice: the chemistry behind moving across the map. |
| to read | E. Ringe, R. P. Van Duyne, L. D. Marks, "Kinetic and thermodynamic modified Wulff constructions for twinned nanoparticles", *J. Phys. Chem. C* **117**, 15859–15870 (2013). [doi:10.1021/jp401566m](https://doi.org/10.1021/jp401566m) | The kinetic Wulff construction (rates in place of surface energies), which is what we draw. Note what twinning adds, which we leave out. |
| to read | C. R. Bealing, W. J. Baumgardner, J. J. Choi, T. Hanrath, R. G. Hennig, "Predicting nanocrystal shape through consideration of surface–ligand interactions", *ACS Nano* **6**, 2118–2127 (2012). [doi:10.1021/nn3000466](https://doi.org/10.1021/nn3000466) | The equilibrium version: shape against ligand coverage through surface energies. A model for tying a map axis to a real synthesis variable. |

## Where our rates come from, and earlier software

| Status | Paper | What it should settle for us |
|---|---|---|
| to read | P. Hartman, P. Bennema, "The attachment energy as a habit controlling factor", *J. Cryst. Growth* **49**, 145–156 (1980). [doi:10.1016/0022-0248(80)90075-5](https://doi.org/10.1016/0022-0248(80)90075-5) | Rates taken as proportional to attachment energy; our Hartman–Perdok rates are a link-count version of this. |
| to read | A. R. Roosen, R. P. McCormack, W. C. Carter, "Wulffman: a tool for the calculation and display of crystal shapes", *Comput. Mater. Sci.* **11**, 16–26 (1998). [doi:10.1016/S0927-0256(97)00167-5](https://doi.org/10.1016/S0927-0256(97)00167-5) | Earlier Wulff-shape software: what it offered, and whether it swept rates. |

## MOFs

| Status | Paper | What it should settle for us |
|---|---|---|
| to read | K. Suresh, A. P. Kalenak, A. Sotuyo, A. J. Matzger, "Metal–organic framework (MOF) morphology control by design", *Chem. Eur. J.* **28**, e202200334 (2022). [doi:10.1002/chem.202200334](https://doi.org/10.1002/chem.202200334) | Designed morphology control for five cubic Zn₄O MOFs, including computational screening of additives. Closest MOF work; check whether it maps shapes against rates. |
| to read | K. Suresh, C. A. Carey, A. J. Matzger, "Metal–organic frameworks (MOFs) morphology control: recent progress and challenges", *Cryst. Growth Des.* **24**, 2288–2300 (2024). [doi:10.1021/acs.cgd.3c01339](https://doi.org/10.1021/acs.cgd.3c01339) | Whether anyone has drawn a shape diagram for a MOF. We found none in a first search; this review should say. |

## A name clash to avoid

"Morphology diagram" usually means something else: the map of dendritic and seaweed growth
patterns against undercooling and anisotropy, e.g. E. Brener, H. Müller-Krumbhaar, D. Temkin,
*Phys. Rev. E* **54**, 2714–2722 (1996), [doi:10.1103/PhysRevE.54.2714](https://doi.org/10.1103/PhysRevE.54.2714).
So we say **shape diagram**.

## Notes

(Add notes under a paper's heading here once it is read: its axes, what it found, and
anything we should change in the app.)
