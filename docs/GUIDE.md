# Guide: making pictures with mof-tiler

mof-tiler makes **pictures for papers and slides from crystal structures**: the atoms, the
underlying net, the natural tiling (the cages), the predicted crystal shape and the chemistry
of a crystal face. It saves one picture at a time (PNG, SVG or PDF), 3D models and videos.
You arrange the pictures into figures in the program you already use (Illustrator, Inkscape,
PowerPoint, Keynote). What matters is that what it draws is correct and looks good in print.

Not installed yet? See [INSTALL.md](INSTALL.md). Scripts and agents: [SCRIPTING.md](SCRIPTING.md)
and [AGENTS.md](../AGENTS.md). Every control, step by step: [SETTINGS.md](SETTINGS.md).

**Contents:** [The layout](#the-layout) ·
[1. From a CIF to a picture](#1-from-a-cif-to-a-picture) ·
[2. Labels](#2-labels-drawn-for-you) · [3. Saving](#3-save-one-picture-png-svg-or-pdf) ·
[4. Matched views](#4-views-that-compare-orthographic-and-lock) · [5. Videos](#5-turntable-videos-export---video) ·
[6. Depth](#6-depth-fog-ambient-occlusion-shadows-look--depth) · [7. Projects](#7-projects-file-top-right) ·
[8. Pores](#8-pores-structure--pores) · [9. Cutaways](#9-cutaways-view---section-and-a-crystal-built-from-cages) ·
[10. Colour check](#10-check-colours-look--check) · [11. 3D models](#11-3d-models-export---3d-model) ·
[12. A figure in the poster style](#12-a-figure-in-the-poster-style) ·
[Tips](#tips) · [Limits](#limits)

## The layout

![The app after opening a CIF: the four stages across the top, the steps of the current stage
down the left, the view, and the direction buttons and Export along the bottom](img/ui-open.png)

- **Across the top:** the four stages of the work, in order: ① **Structure** (atoms),
  ② **Net** (topology), ③ **Tiles** (cages) and ④ **Crystal** (shape and surfaces). **File**
  (open and save CIFs, tilings and projects) is on the right.
- **Down the left:** the numbered steps of the current stage, then **Look**, which sets
  colours, sheen, lighting, depth, background and labels for every view. A step opens its
  panel; the drawing moves over so the panel does not hide it.
- **Along the bottom:** the viewing direction (a, b, c, [111], or a cage's 3-fold axis),
  **Fit**, **Centre** and **View ▾** (perspective or orthographic, section, lock, hydrogens,
  cell edges) on the left; **Export ▾** (picture, 3D model, video, methods) on the right.
- **Turning the view:** drag to turn, scroll to zoom, right-drag (or two-finger drag) to move.
  The view turns about one point: **Centre** puts that point in the middle of what is shown;
  **double-click** a tile or face to turn about it instead (double-click empty space:
  the middle again). In Structure, **double-click an atom** to select every atom of its
  element instead.
- **Tools** (bottom line): what you can do with the atoms or tiles you have clicked on. With
  atoms selected, **Size** and the colour box set the size and colour of their element
  everywhere (Structure, atoms inside tiles, crystal surfaces); **Colours** has the same for
  each element.
- **The tile shelf** (Tiles, on the right, headed Kinds): a picture of each kind of tile, with its symbol,
  how many there are per cell and how many are shown. Click one to select every shown tile of
  that kind (shift-click adds a kind); the tools below then hide them, show only them, or show
  them **with their atoms** (with a whole kind selected, one tile of each kind, the one nearest
  the middle). **One of each, packed** shows one tile of every kind joined face
  to face, to see how they pack. **×** closes the shelf; **Kinds ‹** brings it back.

## 1. From a CIF to a picture

A worked example: the framework of UiO-66 with its pores, for a one-column journal figure.

1. **Structure → Open** a CIF, in any space group. If the file has disorder, partial
   occupancy or solvent, **Clean up** opens by itself and lists the problems.
2. **Clean up → Apply the suggested clean-up.** It keeps the major part of each disorder,
   keeps atoms at ≥ 0.5 occupancy and removes loose molecules (solvent, counter-ions). Every
   edit is listed under **Your edits** and can be undone; you can also decide each item
   yourself. **Keep hydrogens** (on by default) keeps hydrogens that sit on disordered or
   half-occupied sites (hydroxyls, water) with the atom they are bonded to. A charged
   framework needs a look: its counter-ions may belong to the structure.

   **Show** on any item moves in on where its atoms are (atoms in front are cut away, and atoms
   that are not drawn, such as hydrogens, are drawn while you look); **‹ ›** step through each
   place. The view goes back when the item is resolved, or press **Fit**. **Keep these** on a
   group disordered about a symmetry element (a negative CIF group) keeps one orientation. For **atoms too
   close together**, the card works out beforehand what removing each side would do to the
   framework: *keeps the framework whole* (one of two alternative positions: remove it), or
   *cuts the framework* (links of the net would be broken and the tiling would change). When
   every way cuts it, the short contacts are strain in the model, not wrong atoms (NU-1301's
   modelled linkers are an example): **Keep as is**. Deleting atoms by hand warns you in the
   same way when it cuts the framework; undo with ⌘Z / Ctrl+Z.

   ![The clean-up: seven edits listed, and Ready to tile](img/ui-cleanup.png)

3. **Pores → Show the pores** draws the largest empty sphere in each cavity and lists the
   sizes (see [8. Pores](#8-pores-structure--pores)); window sizes: Tiles → Apertures, after finding the tiling. **Sphere size** draws the spheres smaller than measured (the diameters reported do not change), so the framework shows in front of them. **Opacity** (0.2 by default) sets how
   much of the framework shows through.

   ![Pores shown: 8.5 Å and 6.7 Å in UiO-66](img/ui-pores.png)

4. Choose a direction (**a**, **b**, **c**, **[111]**), the number of cells (**Size**), and
   **View ▾ → Orthographic** for a crystallographic view with an exact scale bar. **View ▾ →
   Up** turns the picture so a cell axis points up. **Atoms →
   Show hydrogens** draws the hydrogens.
5. **Look**: the finish (glossy to flat), palette, depth (fog, ambient occlusion, shadows),
   background and labels.
6. **Export ▾ → Picture**: choose what it is for (journal column, slide, poster, or any size),
   the format, and **Save**. The menu stays open, so you can save the same view as PNG, SVG
   and PDF in turn.

   ![Export ▾ → Picture, set for a one-column journal figure](img/ui-export.png)
7. **Export ▾ → Methods**: a methods paragraph for your paper or SI, for this view or for
   everything open (structure and pores, tiling and windows, crystal), with **Copy** and
   **Save as .txt**. File names of saved pictures say what they show (`ZIF-8-cages-windows_…`).

The cleaned structure itself is saved with **Save CIF** (the last step of Structure).

The result, with the legend and scale bar drawn at 7 pt for an 8.5 cm column:

![UiO-66 with its pores, as saved](img/uio66-pores-col1.png)

For tilings: **Tiles → Find the natural tiling** runs the engine on your computer (it needs
Julia; see [INSTALL.md](INSTALL.md)). It takes seconds to many minutes for very large cells,
and is instant the next time. Then **Cluster / Style** chooses the centre cage, how many
shells, a cut-away front, see-through tiles or the framework inside the tiles (**The centre
tile alone** and **With its neighbours** are one click each). One cage with the framework
atoms that build it: click it, then **With their atoms** in the tools below (the others are
hidden, the cage turns see-through, and only its atoms are drawn; **Reach past the faces** in
Cluster sets how far outside its faces they may lie). **Style** sets the tiles' size, bulge and
opacity, and their **rim** (the dark outline): its width (0 for none) and colour (the Look's
outline colour, one colour, or each tile's own colour, darker). **Rounded edges** rounds every
edge and corner (the faces then stay flat and the rims go); **Poster look** sets rounded edges,
no rims, small gaps, saturated colours and the Poster finish (Look) in one click, the style of
POV-Ray tiling posters. **3-fold**, **Face** and the
**a**, **b**, **c** buttons turn the view to a cage's or the cell's axes. Without the local server, run the engine yourself
(`julia --project=engine engine/bin/moftiler.jl cif FILE.cif`) and open the result with
**File → Open tiling**.

What the engine reads: the bonds you see in Structure, each to the exact copy of its
neighbour it reaches (written into the cleaned CIF), so an atom bonded to two copies of the
same atom keeps both bonds. A CIF that is already a net (atoms at node and linker centres,
every listed bond longer than 3 Å, as ToposPro writes them) is read as that net, each atom
one vertex. A framework bonded in only one or two directions (chains, or the layers of a 2D
COF) has no natural tiling; the message says which it is.

In **Crystal**, the predicted shape comes from the structure's atoms (from the net only when a
tiling is open on its own); the panel says which. The **⊥** button next to a face family shows
that face's surface chemistry.

## 2. Labels drawn for you

**Look → Labels** turns on labels:

| Label | Shown in | What it is |
|---|---|---|
| Legend | Atoms, Tiles, Crystal, Surface | Element colours; tile types as face symbols ([4⁶.6⁸]); face families with their share of the surface; broken bonds on a surface |
| Face indices | Crystal | (hkl) on each face turned towards you, with bars over negative indices; skipped where the face is too small for the text |
| Scale bar | Atoms, Tiles (crystal frame), Surface | A 1, 2 or 5 × 10ⁿ length in Å or nm |
| Cell axes | Atoms, Net, Tiles, Crystal | a, b and c as seen from the current direction |

The labels appear on the view straight away, at the size they will have in the saved file. The
**Label size** is in points at the output size, so 7 pt stays 7 pt on a journal page. Choosing
an output size (for example *Journal, one column*) sets a sensible label size.

Saved pictures make room for their labels. If the legend, scale bar or axes
would cover the drawing, the drawing is shrunk and moved into the free part of the frame (the
view on screen does not change). A picture narrower than the screen (a square picture of a wide
window) keeps only as much of the screen's width as the drawing needs. **Fit**, and choosing a
direction, frame the drawing by its outline as seen, so the drawing fills the view.

## 3. Save one picture: PNG, SVG or PDF

In **Export ▾ → Picture**, choose the size (journal column, slide, poster, or any size in px, cm or
inches), the format, and **Save**.

- **PNG**: the rendered 3D view, with the labels drawn on it and the resolution (dpi)
  stored in the file.
- **SVG / PDF**: vector files. Choose how the 3D view is stored:
  - **Vector shapes** turns tiles, crystal faces, outlines, atoms (shaded circles) and bonds
    (shaded sticks) into real shapes. They stay sharp at any size, and you can recolour or
    delete pieces in Illustrator or Inkscape.
  - **Embedded image** keeps the exact 3D rendering as a picture inside the file.

  Either way, the labels are real text.

## 4. Views that compare: orthographic and lock

Both settings are in **View ▾** (bottom left):

- **Orthographic (no perspective).** Parallel edges stay parallel, which is the usual way to
  draw crystallographic views, and scale bars are exact across the whole picture. In
  perspective, the scale bar is correct at the centre of the view.
- **Lock direction and scale.** Every structure, tiling or crystal you draw next keeps the
  current viewing direction and the same Å per centimetre. Use it to compare a series of
  MOFs, or a crystal grown under different conditions. Without it, every view is fitted to
  the window and real size differences are hidden. Pressing a direction button while locked
  changes the direction but keeps the scale.

## 5. Turntable videos (Export ▾ → Video)

Any view can be recorded turning about its own vertical axis, through the centre of the view:

- **Spin** turns 360° (or any angle) and loops seamlessly.
- **Rock** swings back and forth.

You set the length and size (720p up to 4K, or square). The labels turn with the view. The
file is an MP4 of exactly the set length, ready for PowerPoint or Keynote. **Preview** plays
it in the window first. For a cut-away cluster, untick **Tiles → Cluster → Cut away the front
half**, or you will see its open side as it turns. **Crystal → Shapes** finds every kind of shape the face rates can give: **Find the shapes** tries
thousands of rates for the most important face families (each ×0.1 to ×10) and sorts the
crystals by which faces show. The kinds are listed with a picture, how common each is among the
rates tried, and whether it is a rod, a plate or a block; click one to use its rates. The
**shape diagram** puts two families' rates across and up, coloured by kind (or by how elongated the
crystal is), with the present rates as a dot: click anywhere on it to use those rates. Its axes are
multiples of the model's rates, or (**Axes → rate ratios**) each family's rate over a reference
family's, as in published shape diagrams: then the regions do not depend on the rate model, and a
cross marks the model's rates. Coloured lines show where each face appears or disappears (±{hkl}).
**A face counts with** sets whether a family needs 5% of the surface to name a kind, or any area.
**Fit a measured crystal** finds rates whose steady-state shape matches a crystal you measured,
from each face's share of the surface or from its length, width and thickness, and marks them with
a diamond (a cubic crystal is always as long as wide, so length : width : thickness cannot fit one).
**Shift-click** on the map sets a growth path: the crystal starts at the dot's rates and ends at
the point clicked (drawn as an arrow), and **Grow → Preview** shows it changing on the way, as a
modulator added through the synthesis would. The arrow is the steady-state path (a crystal grown fully at each set of
rates on it); the square is where one crystal growing along it actually ends, since its shape lags. **What came before** lists the earlier work on shape diagrams (the
full reading list is [SHAPE_DIAGRAM_READING.md](SHAPE_DIAGRAM_READING.md)).
Growth videos are separate (**Crystal →
Grow**): there each face family can also change its rate from the start of the growth to the
end, gradually or at a chosen size (**Rates during growth**). By default the video runs by
**unit cell count**: set how many cells the crystal ends with, and see each cell as a block
(its Wigner–Seitz cell, which has the lattice's own shape, e.g. a hexagonal prism for NU-1000;
or the unit cell's box), coloured as the face it lies under, so the colours run on into the
faceted crystal,
or, after Tile, as its cages; switch "Run by" to *Final size* for the zoom-out video. A preview or recording ends on
the grown crystal; **Reset** goes back to the crystal of the Faces panel. In **Faces**, click a
face in the view (or a family's name) to pick its family out, and point at a row to see its
faces; the list shows the families on the crystal, the others under **Also the families not
on the crystal**.

## 6. Depth: fog, ambient occlusion, shadows (Look → Depth)

- **Fog** fades the far side towards the background, so the front reads first.
- **Ambient occlusion** darkens crevices and contacts, so packed cages and atoms look solid.
- **Shadows** are cast by the key light. They are most visible with **Light from: Above** or
  **Side**.

All three apply to the view, PNGs and videos. Fog also tints vector files. Ambient occlusion
and shadows need the rendered image, so use a PNG (or **Embedded image** in SVG and PDF) to
keep them.

## 7. Projects (File, top right)

**Save project** writes one `.moftiler.json` file. It holds the structure (with its clean-up
history, so undo still works), the tiling, every panel and menu setting, the look, labels,
camera, projection and lock, the crystal rates and the surface being shown. **Open project**
puts everything back as it was, so a picture can be
changed months later or handed to a colleague. Licensed CIFs end up inside the project
file, so share it under the same terms as the CIF.

## 8. Pores (Structure → Pores)

**Show the pores** draws the largest empty sphere in each cavity, see-through (opacity 0.2 by
default, so the framework reads through them). Each sphere touches the
atoms' van der Waals surfaces; this is the "largest included sphere" (Di) usually quoted for
MOF pores. Pores of the same size share a colour, and the legend lists their diameters, for
example HKUST-1: Ø 13.3 Å and Ø 11.1 Å (the two large cages, 4 per cell each) and Ø 5.5 Å (the
small pockets, 8 per cell). The search finds each cavity on a grid of about 0.5 Å and then
refines its sphere off the grid, so cavities that are the same by symmetry come out the same
size. The value depends on the radii used (Bondi here), so other programs differ by a few
tenths of an ångström. Once a tiling is found, `pores()` also says which cage each pore sits in.
Each kind has a colour and a tick box in the list: change the colour, or untick to hide it.

**Apertures (Tiles → Apertures).** With a tiling found from the open CIF, every face
two cages share is a window. Its free opening is the region of the face, inside its ring, clear
of the atoms' van der Waals surfaces. **Show the windows between cages** draws them in one of
two ways. **Pipes** (the default) draws each window true to size: a pipe as wide as the
window's Ø, centred at its narrowest point, across the gap between the two cages (a flat disc
where the tiles touch), so a 1.8 Å window looks half as wide as a 3.7 Å one. Smaller tiles give
longer pipes (**Style → Tile scale**; turning the windows on makes the tiles 0.75 if they are
larger). **Outline the window rings** marks each window's ring on the cages' faces in its colour.
**Free area** draws instead the free opening itself, flat in the shared face: its shape, not
just its size; seen best through see-through tiles. The list (and legend) gives for each kind
of window, e.g. ZIF-8's 6-ring: Ø 3.3 Å, the largest sphere that passes (the pore-limiting
diameter); 4.0 × 3.9 Å, the widest and narrowest spans of the opening a 1 Å probe sweeps; and
its area. Untick a kind to hide it. **Join each cage's pore to its windows** (necks) adds a
tapered pipe from the pore sphere of each cage to each of its windows, and the pores, so the
cavities and windows read as one network of balls and pipes: best with one cage and its
neighbours (Shells 1, other types 0) and tile opacity around 0.15; with Pores → Sphere size
below 1 the pipes show more. A cage with no pore inside, or whose pore nearly reaches the
window, gets no neck there; the panel names cages with no pore.
Sizes are for a rigid framework; linkers that swing can let larger molecules through.
A ring whose nodes lie more than 1 Å off its plane is marked **puckered** (ZIF-1's 8-rings,
2.8 Å): its opening is measured flat in that plane, so its Ø is approximate.

## 9. Cutaways (View ▾ → Section) and a crystal built from cages

- **Section** cuts away part of any view, either the front part (the plane faces you) or
  everything beyond an (hkl) plane. **Depth** moves the plane. Tiles and atoms are removed
  whole, so the cut stays clean; other views are cut through.
- **Crystal → Faces → Built from cages** fills the predicted crystal shape (at the current
  rates) with the tiling's real cages, a chosen number of cages across. Tick **Cut away the
  front** to show the inside. This needs a tiling made from the same CIF. **Tiles → Cluster
  → Clear shape** returns to the normal cluster.

## 10. Check colours (Look → Check)

The view and its labels can be shown as seen with deuteranopia,
protanopia or tritanopia (Machado et al. 2009), or in greyscale for print. This changes only
the screen; saved files keep their colours. If two tile types become hard to tell apart, try
**Look → Palette → Colour-blind safe**.

## 11. 3D models (Export ▾ → 3D model)

The current view as a 3D file: the tiles, crystal faces, atoms and bonds, pores and surface
slabs that are drawn. Outlines can be included as thin rods.

| Format | For | Colours | Units |
|---|---|---|---|
| **STL** | 3D printing | no | millimetres; you set the longest side (default 100 mm) |
| **GLB** (glTF) | Blender, PowerPoint (Insert → 3D Models), web viewers | yes | centimetres |
| **USDZ** | Keynote, Apple Quick Look, AR on iPhone and iPad | yes | centimetres |

Every tile, atom and bond is exported as a closed solid that slicers accept. Bond halves
overlap slightly inside the atoms, so they never meet face to face. Tiles shrunk apart print
as separate pieces: set **Tiles → Style → Shrink** to 100% for one piece. The same applies
to fragments cut off at the cell edge. Selection and surface haloes are left out.

## 12. A figure in the poster style

The pictures of tiling posters (glossy cages, pores as coloured balls inside the framework)
take a few settings; made this way, each panel can go into a figure as it is.

1. **Cages.** Tiles → Find the natural tiling, then **Style → Poster look**: rounded edges, no
   rims, small gaps, saturated colours and the **Poster** finish. **Rounded edges** sets how
   much they are rounded on its own.
2. **Pores in the cages' colours.** The Pores list says which cage each pore sits in once the
   tiling is found; give each pore its cage's colour (click its swatch), set **Opacity** to 1
   and **Sphere size** to about 0.6, so the framework shows in front of the spheres. In
   Structure mode, one unit cell along [111] usually reads best; along a cell axis, cavities
   of different sizes lie behind one another.
3. **One cage with its framework.** Tiles → Cluster: Shells 1 with the other kinds at 0, and
   **Show the structure's atoms inside the tiles**, tile opacity about 0.12.
4. **Panels at one scale.** Turn the first (largest) cage to the view you want, **View ▾ →
   Lock**, then show each other cage and press **Centre**: the scale bars match, so sizes
   compare directly. Unlock afterwards.
5. **The packing.** Tiles' shelf → **One of each, packed**; look along a cell axis so every
   kind shows.
6. **One key for the figure.** Labels → Legend off in each panel (the scale bar can stay), and
   one panel with the legend for the key, or draw the key in the figure itself.

Save each panel at the size it will have in print (Export ▾ → Picture, e.g. Journal, one
column), and **Export ▾ → Methods → Everything open** for the methods paragraph.

## Tips

- For a series (MOF A vs B, or rates before and after a modulator), set one view, turn on
  **Lock**, then save a picture of each case. Locked pictures all keep the same scale (they
  are not refitted or shrunk to make room for labels), so they compare directly side by side.
- **Look → Flat** with **Okabe–Ito** colours gives clean, colour-blind-safe schematics that
  stay small as vector files.
- Dark slide backgrounds: choose **Look → Slide (dark)**, or save with a transparent
  background so the picture sits on any colour.
- A **Look** file and a **Style** file (Tiles → Style) save your settings, so a figure can
  be made again months later.

## Limits

- **Vector shapes are a projection.** Tile faces are flat (the face bulge and rounded edges are dropped), and
  shapes are drawn back to front. Overlapping see-through tiles or a surface plane cutting
  through atoms can be ordered slightly wrongly; use **Embedded image** for those pictures.
- **Vector shading is approximate.** One light, a gradient per sphere and stick, and no
  reflections, ambient occlusion or shadows (fog is kept). For the glossy look, use PNG or
  **Embedded image**.
- **Fonts.** PDFs use the standard Helvetica fonts without embedding them (every PDF reader
  has them). If a journal insists on embedded fonts, open the PDF in Illustrator or Inkscape
  and save it again, or submit the PNG.
- **Scale bars** are exact in orthographic views. In perspective they are correct at the
  centre of the view. Tilings in the ideal (symmetric) frame have no scale bar, because their
  units are not Å.
