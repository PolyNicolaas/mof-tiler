<!-- Reading list for the Crystal → Shapes step. Short form of each paper is in REFERENCES.md. -->
# Shape diagrams: reading list

**Crystal → Shapes** draws a *shape diagram*: crystal shapes (kinetic Wulff shapes) mapped
against the relative growth rates of the face families. A shift-click growth path walks through
the shapes reachable by changing the rates during growth, which the literature calls an
*attainable region*. This page lists the work that came before us, what we hope each paper
settles, and whether we have read it in full yet.

Status: **to read** = known only from its abstract and journal record; **read** = full text
checked, with notes in the Notes section. First reading: 10 December 2026. Every DOI here was checked against Crossref (December 2026).

Drop the PDFs in `docs/papers/`. That folder is git-ignored: the papers are copyrighted, so
keep them local and only commit the notes.

## The idea itself

| Status | Paper | What it should settle for us |
|---|---|---|
| read | M. Salvalaglio, T. Vetter, M. Mazzotti, M. Parrinello, "Controlling and predicting crystal shapes: the case of urea", *Angew. Chem. Int. Ed.* **52**, 13369–13372 (2013). [doi:10.1002/anie.201304562](https://doi.org/10.1002/anie.201304562) | Introduces the name *shape diagram*: habit against relative growth rates. Check its axes (rate ratios? log scale?), how it draws the borders between habits, and how it places measured crystals on it. This is the closest match to our map. |
| to read | R. C. Snyder, M. F. Doherty, "Faceted crystal shape evolution during dissolution or growth", *AIChE J.* **53**, 1337–1348 (2007). [doi:10.1002/aic.11132](https://doi.org/10.1002/aic.11132) | Growing crystals tend to a *steady-state shape* set by the rate ratios. Check this justifies drawing one shape per point, and what it says about faces that grow out. |
| to read | M. A. Lovette, M. Muratore, M. F. Doherty, "Crystal shape modification through cycles of dissolution and growth: attainable regions and experimental validation", *AIChE J.* **58**, 1465–1474 (2012). [doi:10.1002/aic.12707](https://doi.org/10.1002/aic.12707) | The *attainable region*: which shapes changing conditions over time can reach. Compare with our growth paths (rates changing from a start point to an end point). |
| read | M. A. Lovette, A. R. Browning, D. W. Griffin, J. P. Sizemore, R. C. Snyder, M. F. Doherty, "Crystal shape engineering", *Ind. Eng. Chem. Res.* **47**, 9812–9833 (2008). [doi:10.1021/ie800900f](https://doi.org/10.1021/ie800900f) | The overall method (rates from structure, then shape), and any maps of shape against rates. |
| read | P. Neugebauer, J. Cardona, M. O. Besenhard et al., "Crystal shape modification via cycles of growth and dissolution in a tubular crystallizer", *Cryst. Growth Des.* **18**, 4403–4415 (2018). [doi:10.1021/acs.cgd.8b00371](https://doi.org/10.1021/acs.cgd.8b00371) (open access) | Experimental test of the Snyder/Lovette cycling idea; also summarises what Snyder & Doherty 2007 showed. |

## Reviews

| Status | Paper | What it should settle for us |
|---|---|---|
| to read | P. Dandekar, Z. B. Kuvadia, M. F. Doherty, "Engineering crystal morphology", *Annu. Rev. Mater. Res.* **43**, 359–386 (2013). [doi:10.1146/annurev-matsci-071312-121623](https://doi.org/10.1146/annurev-matsci-071312-121623) | The state of the field and its vocabulary. |
| to read | J. Li, C. J. Tilbury, S. H. Kim, M. F. Doherty, "A design aid for crystal growth engineering", *Prog. Mater. Sci.* **82**, 1–38 (2016). [doi:10.1016/j.pmatsci.2016.03.003](https://doi.org/10.1016/j.pmatsci.2016.03.003) | Whether a "design aid" like our map has been built before, and how it is presented. |

## Nanocrystals: the same idea, one rate ratio at a time

| Status | Paper | What it should settle for us |
|---|---|---|
| read | Z. L. Wang, "Transmission electron microscopy of shape-controlled nanocrystals and their assemblies", *J. Phys. Chem. B* **104**, 1153–1175 (2000). [doi:10.1021/jp993593c](https://doi.org/10.1021/jp993593c) | The classic cube → cuboctahedron → octahedron series against R = rate{100}/rate{111}. Our map with {100} and {111} on the axes should match it. |
| read | Y. Xia, Y. Xiong, B. Lim, S. E. Skrabalak, "Shape-controlled synthesis of metal nanocrystals: simple chemistry meets complex physics?", *Angew. Chem. Int. Ed.* **48**, 60–103 (2009). [doi:10.1002/anie.200802248](https://doi.org/10.1002/anie.200802248) | How capping agents and additives shift the rate ratio in practice: the chemistry behind moving across the map. |
| read | E. Ringe, R. P. Van Duyne, L. D. Marks, "Kinetic and thermodynamic modified Wulff constructions for twinned nanoparticles", *J. Phys. Chem. C* **117**, 15859–15870 (2013). [doi:10.1021/jp401566m](https://doi.org/10.1021/jp401566m) | The kinetic Wulff construction (rates in place of surface energies), which is what we draw. Note what twinning adds, which we leave out. |
| to read | C. R. Bealing, W. J. Baumgardner, J. J. Choi, T. Hanrath, R. G. Hennig, "Predicting nanocrystal shape through consideration of surface–ligand interactions", *ACS Nano* **6**, 2118–2127 (2012). [doi:10.1021/nn3000466](https://doi.org/10.1021/nn3000466) | The equilibrium version: shape against ligand coverage through surface energies. A model for tying a map axis to a real synthesis variable. |

## Where our rates come from, and earlier software

| Status | Paper | What it should settle for us |
|---|---|---|
| read | P. Hartman, P. Bennema, "The attachment energy as a habit controlling factor", *J. Cryst. Growth* **49**, 145–156 (1980). [doi:10.1016/0022-0248(80)90075-5](https://doi.org/10.1016/0022-0248(80)90075-5) | Rates taken as proportional to attachment energy; our Hartman–Perdok rates are a link-count version of this. |
| to read | A. R. Roosen, R. P. McCormack, W. C. Carter, "Wulffman: a tool for the calculation and display of crystal shapes", *Comput. Mater. Sci.* **11**, 16–26 (1998). [doi:10.1016/S0927-0256(97)00167-5](https://doi.org/10.1016/S0927-0256(97)00167-5) | Earlier Wulff-shape software: what it offered, and whether it swept rates. |

## MOFs

| Status | Paper | What it should settle for us |
|---|---|---|
| read | K. Suresh, A. P. Kalenak, A. Sotuyo, A. J. Matzger, "Metal–organic framework (MOF) morphology control by design", *Chem. Eur. J.* **28**, e202200334 (2022). [doi:10.1002/chem.202200334](https://doi.org/10.1002/chem.202200334) | Designed morphology control for five cubic Zn₄O MOFs, including computational screening of additives. Closest MOF work; check whether it maps shapes against rates. |
| read | K. Suresh, C. A. Carey, A. J. Matzger, "Metal–organic frameworks (MOFs) morphology control: recent progress and challenges", *Cryst. Growth Des.* **24**, 2288–2300 (2024). [doi:10.1021/acs.cgd.3c01339](https://doi.org/10.1021/acs.cgd.3c01339) | Whether anyone has drawn a shape diagram for a MOF. We found none in a first search; this review should say. |

## Growth and dissolution cycles (for a future "cycles" feature)

Found by following the papers that cite Snyder, Studener & Doherty 2007 and Lovette, Muratore &
Doherty 2012. OA = a free copy is listed (link given). Read in this order:

| Status | Paper | What it should settle for us |
|---|---|---|
| to read | R. C. Snyder, S. Studener, M. F. Doherty, "Manipulation of crystal shape by cycles of growth and dissolution", *AIChE J.* **53**, 1510–1517 (2007). [doi:10.1002/aic.11174](https://doi.org/10.1002/aic.11174) | The original idea and its model: how a dissolution step is modelled (which faces, what rates), and why cycling reaches shapes growth cannot. |
| to read | R. C. Snyder, S. Veesler, M. F. Doherty, "The evolution of crystal shape during dissolution: predictions and experiments", *Cryst. Growth Des.* **8**, 1100–1101 (2008). [doi:10.1021/cg7008495](https://doi.org/10.1021/cg7008495) | Short test of the dissolution model against experiment. |
| to read | A. Reinhold, *Crystal Shape Modeling and Convex Geometry – Analysis of Geometric State Spaces*, PhD thesis, TU Munich (2015). OA: [urn:nbn:de:bvb:91-diss-20150428-1226562-1-5](http://nbn-resolving.de/urn/resolver.pl?urn:nbn:de:bvb:91-diss-20150428-1226562-1-5) | The geometry under our whole Shapes step: which face-distance vectors give which shapes, and how to move between them. Free. |
| to read | C. Borchert, *Topics in Crystal Shape Dynamics*, PhD thesis, Otto-von-Guericke-Universität Magdeburg (2012). OA: [hdl:11858/00-001M-0000-0013-889D-9](https://hdl.handle.net/11858/00-001M-0000-0013-889D-9) | Shape evolution equations when faces appear and vanish, including dissolution. Free. |
| to read | C. Borchert, K. Sundmacher, "Efficient formulation of crystal shape evolution equations", *Chem. Eng. Sci.* **84**, 85–99 (2012). [doi:10.1016/j.ces.2012.06.011](https://doi.org/10.1016/j.ces.2012.06.011) | The published form of the thesis method; compare with our growth.js integration. |
| to read | M. Jiang et al., "Modification of crystal shape through deep temperature cycling", *Ind. Eng. Chem. Res.* **53**, 5325–5336 (2014). [doi:10.1021/ie400859d](https://doi.org/10.1021/ie400859d) | Experimental cycling and its modelling; Jiang's MIT thesis (2015, OA: [hdl:1721.1/98708](http://hdl.handle.net/1721.1/98708)) may cover the same work. |
| to read | H. Eisenschmidt, A. Voigt, K. Sundmacher, "Face-specific growth and dissolution kinetics of potassium dihydrogen phosphate crystals from batch crystallization experiments", *Cryst. Growth Des.* **15**, 219–227 (2015). [doi:10.1021/cg501251e](https://doi.org/10.1021/cg501251e) | Measured face-specific growth *and* dissolution rates: what real numbers look like. |
| to read | H. Eisenschmidt, N. Bajcinca, K. Sundmacher, "Optimal control of crystal shapes in batch crystallization experiments by growth–dissolution cycles", *Cryst. Growth Des.* **16**, 3297–3306 (2016). [doi:10.1021/acs.cgd.6b00288](https://doi.org/10.1021/acs.cgd.6b00288) | Choosing a sequence of cycles to hit a target shape. |
| to read | S. Bötschi, D. R. Ochsenbein, M. Morari, M. Mazzotti, "Multi-objective path planning for single crystal size and shape modification", *Cryst. Growth Des.* **17**, 4873–4886 (2017). [doi:10.1021/acs.cgd.7b00837](https://doi.org/10.1021/acs.cgd.7b00837) (OA postprint at ETH research collection) | Paths through shape space with growth and dissolution: closest to our growth paths. |
| to read | S. Bötschi, A. K. Rajagopalan, M. Morari, M. Mazzotti, "Feedback control for the size and shape evolution of needle-like crystals in suspension. IV. Modeling and control of dissolution", *Cryst. Growth Des.* **19**, 4029–4043 (2019). [doi:10.1021/acs.cgd.9b00445](https://doi.org/10.1021/acs.cgd.9b00445) (OA) | A dissolution model for faceted crystals, open access. |
| to read | F. Salvatori, P. Binel, M. Mazzotti, "Efficient assessment of combined crystallization, milling, and dissolution cycles for crystal size and shape manipulation", *Chem. Eng. Sci. X* **1**, 100004 (2019). [doi:10.1016/j.cesx.2018.100004](https://doi.org/10.1016/j.cesx.2018.100004) (OA) | Attainable regions of shape when cycles are combined; open access. |
| to read | M. R. Singh, N. Nere, H.-H. Tung, S. Mukherjee, S. Bordawekar, D. Ramkrishna, "Measurement of polar plots of crystal dissolution rates using hot-stage microscopy", *Cryst. Growth Des.* **14**, 5647–5661 (2014). [doi:10.1021/cg500939t](https://doi.org/10.1021/cg500939t) | Dissolution rate as a function of orientation: how new faces open at edges and corners. |
| to read | N. Prajapati, M. Späth, L. Knecht, M. Selzer, B. Nestler, "Quantitative phase-field modeling of faceted crystal dissolution processes", *Cryst. Growth Des.* **21**, 3266–3279 (2021). [doi:10.1021/acs.cgd.0c01715](https://doi.org/10.1021/acs.cgd.0c01715) (OA at KIT) | Simulation of faceted dissolution; a check on any simple model we write. |

## A name clash to avoid

"Morphology diagram" usually means something else: the map of dendritic and seaweed growth
patterns against undercooling and anisotropy, e.g. E. Brener, H. Müller-Krumbhaar, D. Temkin,
*Phys. Rev. E* **54**, 2714–2722 (1996), [doi:10.1103/PhysRevE.54.2714](https://doi.org/10.1103/PhysRevE.54.2714).
So we say **shape diagram**.

## Notes

### What the reading confirmed

- **The name and the idea.** Salvalaglio et al. 2013 draw a *shape diagram* (SD): the regions of
  relative-growth-rate space in which each habit exists, with each habit named by the faces it
  shows, and the lines where a face appears or disappears as region borders. Our Shapes step does
  the same: kinds are named by the families on the shape, coloured as regions on the map. They
  note that with more than three faces the diagram needs more dimensions; our sampling of up to
  six families with a 2D slice is one way to handle that.
- **One shape per set of rates.** Lovette et al. 2008 (section 7) give the shape model our growth
  code uses: each face moves out at its own rate, dH/dt = G (their eq 33; ours in growth.js). With
  constant rates the shape tends to a single, stable steady state whatever the seed (their eqs
  34–36, the Frank–Chernov condition). So drawing one shape per point is right, provided the
  crystal grew long enough at those rates. Ringe et al. 2013 call this the *kinetic Wulff
  construction* (h_i = λ v_i, their eqs 12–13), as we do; it holds when face velocity depends
  weakly or linearly on the driving force.
- **The Wulff code itself.** Wang 2000 (Fig. 5a) gives the cube → truncated octahedron →
  octahedron series against R = v{100}/v{111}: cube up to R = 0.58, cuboctahedron at 0.87,
  octahedron from 1.73. Our `wulffShape` reproduces this exactly (cube to R = 0.577; at 0.866,
  63.4 % {100} : 36.6 % {111}, the cuboctahedron's area ratio; octahedron from 1.732).
- **Growth paths as history.** Xia et al. 2009 (Fig. 10) show a single crystal going cube →
  cuboctahedron → octahedron as material keeps adding to {100}: a shape change during growth,
  which is what our Grow preview shows along a growth path.
- **The ×10 cap.** Lovette et al. 2008 give rough faces a relative rate of 10 in their ibuprofen
  example, as "at least 10 times faster" than layer growth; such faces vanish. Our ×0.1–×10
  range is in line with that.
- **Known MOF habits, checked against our default rates** (examples in app/examples):

  | MOF | Habit reported (Suresh, Carey & Matzger 2024; Suresh et al. 2022) | BFDH | net model |
  |---|---|---|---|
  | MOF-5 | cube, {100} | 78 % {111}, 22 % {100}: wrong | 95 % {100}: right |
  | HKUST-1 | octahedron, {111} (no additive) | 78 % {111} | 90 % {111}: right |
  | ZIF-8 | rhombic dodecahedron, {110} (no additive) | 100 % {110}: right | 100 % {110}: right |

  The net (link-count) model gets all three; BFDH misses MOF-5, because the F-centred lattice
  makes d{111} > d{100}.

### Where we differ, or should be careful

- **Axes.** Salvalaglio's axes are −ln(v{111}/v{001}) and −ln(v{110}/v{001}): log ratios to a
  reference face. Ours are log multipliers of the model's own rates (×1 = the model's guess),
  with the other families held at ×1. The borders between regions are pure geometry in both;
  only the origin differs. With ratio axes, our maps could be compared with published diagrams
  directly and would not depend on the rate model at all; the model would only place the dot.
- **Kinds by a 5 % share.** Salvalaglio name a habit by every face present; we count a family
  only above 5 % of the surface, so shapes with a sliver of a face are grouped with their
  neighbours. Worth saying in the app, or offering "any area" as an option.
- **Two kinds of path.** Salvalaglio's arrows in the SD are *steady-state trajectories*: the
  habit as a condition (additive concentration, supersaturation) changes, each point a crystal
  grown fully at those rates. Our shift-click arrow traces the same line through rate space, but
  the Grow preview shows *one crystal's history* while the rates change, and that crystal lags
  behind the steady state. Both are useful; the app should say which it shows. (Lovette et al.
  2012, attainable regions, not read yet, is the paper for the history kind.)
- **Supersaturation.** Salvalaglio: at high supersaturation the barriers vanish and every
  solvent gives the same limiting shape, at the origin of their diagram (all rates equal).
  Hartman & Bennema 1980 find habits isometric where the linear BCF law holds and extreme
  (one form dominating) where the parabolic BCF law or polynucleation holds; in the parabolic
  regime the habit does not depend on supersaturation, while in the linear and polynucleation
  regimes more supersaturation makes it more isometric. So "towards equal rates" is a
  meaningful direction on our map, though not a universal one.
- **How rates follow attachment energy.** Hartman & Bennema: the relative rate always rises with
  the attachment energy E_att, but how steeply depends on the growth mechanism; R ∝ E_att is a
  crude first approximation. Our net model is that approximation. The map's multipliers cover
  the other cases; an exponent (R ∝ E_att^n) would be a direct way to show them.
- **Growth units in MOFs.** Suresh, Carey & Matzger 2024 (section 3): BFDH, attachment-energy
  and modified-attachment-energy models "are ineffective in recognizing growth units in MOFs"
  because SBUs and their network do not make simple growth units, and no prediction model
  applies to all MOFs. Our net model counts links between nodes (SBUs) per slice, which answers
  part of this, but it is still a geometric proxy; the three habits above are its only check
  so far.
- **No MOF shape diagram found.** Neither Matzger paper draws one; the 2024 review says MOF
  morphology control is mostly empirical. A shape diagram for MOFs still looks new.
- **What we leave out.** Twinned crystals, re-entrant growth and defect-enhanced faces (Ringe et
  al. 2013; Xia et al. 2009) give shapes no single-crystal Wulff construction can. Rare in our
  MOFs, but a limit to state.

### Neugebauer et al. 2018 (cycles of growth and dissolution)

- Restates Snyder & Doherty 2007 (not yet read directly): growing crystals tend to a steady
  state, dissolving ones do not, so cycles change the shape continuously instead of settling.
- During dissolution the fastest-moving planes dominate, and new faces open at edges and
  corners; faces absent from the growth shape are "virtual" and come back while dissolving.
- A cycle changes the shape only if the growth and dissolution rates are not in the same
  ratio for every face (through solvent or additive, different mechanisms, or virtual faces).
  So dissolution in the app needs its own per-face rates, not the growth rates with a minus sign.
- Experiment: aspirin cycled 25 times between S = 1.23 and 0.89. In ethanol, rods turn into
  plates; in hexanol they become more needle-like. The solvent acts mainly on growth, not
  dissolution. The authors suggest successive solvents could make almost any convex shape:
  an attainable-region claim.
- Measurement: crystals are reported as cuboids, length × width × thickness, with aspect ratio
  W/L and T/W from many projections; Feret diameters from one 2D view underestimate the aspect
  ratio. If the app fits rates to a measured crystal, L:W:T and these ratios are what people
  will have, more often than face areas.

### Built from these notes (December 2026)

- Ratio axes with a reference family; the model's rates as a cross (Salvalaglio).
- Lines where each face appears or disappears, labelled ±{hkl}; kinds counted by any area or 5 %.
- The growth path's end marked beside the arrow, so the lag behind the steady state shows.
- Fit a measured crystal (face areas, or length : width : thickness) to rates (Frank–Chernov
  inverse; Lovette et al. 2008), marked on the map.
- The net model as the default, a rate-contrast exponent (Hartman & Bennema), and tests:
  `tools/check_morphology.mjs` (Wang's thresholds) and `tools/check_habits.py` (MOF-5, HKUST-1,
  ZIF-8 habits).
- Node-to-node spans across each window and its lattice plane (Windows step). Check: MOF-5's
  four-ring windows lie in {100} with 18.26 Å across, against Suresh et al.'s 18.30 Å oxo–oxo.
- The methods paragraph names the kinetic Wulff (Frank–Chernov) construction and the limits.

### Ideas the papers suggest (first list; most now built, see above)

- Ratio axes (log v_x/v_ref), as in Salvalaglio, as an option on the map.
- Draw the border lines where a face appears or disappears, labelled "+/− {hkl}".
- An exponent on the rate model, or a "supersaturation" slider that moves rates towards equal.
- Matzger's design rule: a bent dicarboxylate that spans two clusters across a {100} pore
  window slows {110} (cube → rhombic dodecahedron); a tricarboxylate spanning three clusters
  slows {111} (→ octahedron). The Windows step already measures those windows; it could suggest
  which faces an additive of a given span would slow.
- Note for reading Suresh et al. 2022: their truncated octahedra are described as "eight
  hexagonal {110} and six square {100}" facets; a truncated octahedron's hexagons are {111}.
  Check their figures before quoting the indices.

### Still to read

Snyder & Doherty 2007 and Lovette, Muratore & Doherty 2012 (the two on shape evolution and
attainable regions), then Dandekar et al. 2013, Li et al. 2016, Bealing et al. 2012 and
Roosen et al. 1998 (Wulffman).
