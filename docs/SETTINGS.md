# Settings

Every control in the app, step by step, with the words the app shows for it (its label,
its tooltip in *italics*, and the hints beneath). Generated from `app/index.html` by
`tools/gen_settings_docs.py`; [GUIDE.md](GUIDE.md) explains how to use them together, and
[API.md](API.md) gives the same settings as script calls.

## Structure

### Open

Open a CIF.

**Crystal structure**

- Open CIF…

### Clean up

Disorder, occupancy, clashes and loose molecules: you decide each change.

**Suggested clean-up**

  Keeps the major part of each disorder (an alternative that overlaps it is removed), keeps partly occupied atoms at ≥ 0.5 occupancy, and removes loose molecules (solvent, counter-ions). Each step is listed below and can be undone. Check charged frameworks: counter-ions may belong to the structure.
- Keep hydrogens
  On: hydrogens on disordered or half-occupied sites (hydroxyls, water) are kept with the atom they are bonded to. Off: they go with their site. Whether hydrogens are drawn is set in Atoms → Show hydrogens.
- Apply the suggested clean-up

**Your edits**

  Every change is listed at the top of the cleaned CIF. Undo is in the toolbar.

### Size

How many unit cells to show.

**Unit cells**

- Along a, b, c
- Show the cell edges
  Bonds that leave the shown cells are drawn as half bonds.

### Atoms

How atoms and bonds are drawn.

**Drawing**

- Ball & stick
- Sticks
- Space filling
- Show hydrogens
- Ball size
- Bond thickness

### Pores

The cavities: largest empty spheres.

**Pores**

- Show the pores
- Opacity
- Sphere size — *Draw the spheres smaller than measured so the framework shows in front (the sizes reported do not change)*

### Colours

Element colours.

**Element colours and sizes Jmol**

- One colour for all bonds
  Untick an element to hide it (and its bonds). The number sets the size of its balls, times the usual (Atoms sets the size of all). Bonds otherwise take their atoms' colours, half each. Double-click an atom in the drawing to select its element.
- Reset colours and sizes

### Save CIF

Save the cleaned CIF, with the list of your edits (pictures: the Export menu, bottom right).

**Files**

- Cleaned CIF (P1)
  Pictures, 3D models and videos: the Export menu, bottom right.

## Net

### Open

Open a scene made by the engine from a CIF.

**Scene**

- Open scene…
  A scene made from a CIF (moftiler.jl cif) holds the net as found in the structure and its reference drawing. Open the same CIF in Atoms to show the atoms too.

### Net

How the nets are drawn.

**Drawing**

- Unit cells a, b, c
- Vertex size
- Edge thickness
- Edge colour
- Whole edges in the cells
- All edges, as stubs
- Cell edges
- Atoms behind the structure's net
- Atom opacity

**Vertex types**


### Compare

The structure's net against the reference.

**The two nets**


**Selected vertex**


## Tiles

### Open

Open a tiling made by the engine.

**From the open structure**

- Find the natural tiling

**Tiling scene**

- Open scene…
- NU-1301 (nun) example

### Kinds

Each kind of tile: its colour, hide it, how far out it is drawn.

**Kinds of tile up to shell**

  Untick a kind to hide it; the colour box sets its colour. The shelf on the right shows each kind; click one there to select those tiles. Up to shell (with Shells of neighbours in Cluster): draw that type only out to that shell; blank draws it in every shell.

### Cluster

Which tiles to show around the centre.

**Around the centre**

- Centre tile
- Shells of neighbours
  1: the centre tile and the tiles sharing a face with it; 2: and theirs. 0: every tile within the radius below.
- Cut away the front half
- Radius: (with shells 0)
- The centre tile alone
- With its neighbours
  Any tiles alone: click them in the view, then Show only these in the tools line below it.
- Clear shape (crystal of cages)

**Atoms**

- Show the structure's atoms inside the tiles
- Only for the selected tiles (else every tile shown)
- Reach past the faces (Å) — *How far outside a tile's faces its atoms may reach: more brings whole nodes and linker rings, less only what lies on the faces*
  One tile with the atoms that build it: click it, then With their atoms in the tools below.

### Apertures

The windows between cages: sizes, and how they are drawn.

**Windows between cages**

- Show the windows
  Each face two cages share is a window. Ø: the largest sphere that passes, rigid framework. Untick a kind to hide it.
- About these numbers
  Ø is the pore-limiting diameter: the largest sphere that passes through the opening, measured in the plane of the shared face to the atoms' van der Waals surfaces (Bondi radii), for a rigid framework; flexible linkers can let larger molecules through. Then the widest × narrowest free spans of the opening (swept by a 1 Å probe) and its free area. A puckered ring (nodes more than 1 Å off its plane) is measured flat in that plane, so its Ø is approximate.
  Node to node: distances between the net's nodes (building-unit centres) along and across the window's ring, and the lattice plane it lies in. An additive whose two binding groups span the distance across can bridge two nodes over the window and slow the growth of particular faces: in MOF-5, 18.3 Å across {100} windows, a matching bent dicarboxylate gives rhombic dodecahedra (Suresh et al., Chem. Eur. J. 2022).

**Drawn as**

- Pipes
- Free area
- Outline the window rings on the faces — *Outline each window's ring on the faces of the cages, in the window's colour*
- Opacity
- Also the outer windows of a cluster (to cages not drawn)

**Necks to the pores**

- Join each cage's pore to its windows
- Neck colour (as its window / as its pore / one colour)
  Pores and windows read as one void network. A cage with no pore inside gets no necks. Best with one cage (The centre tile alone, in Cluster) and see-through tiles (Style, opacity about 0.12).

### Style

Material and outlines.

**Tiles**

- Tile scale
- Face bulge
- Rounded edges
- Rim width (px; 0: none)
- Rim colour (as Look's outline / one colour / each tile's colour, darker)
- Opacity
  The dark rim of each tile is its outline: set its width and colour here (0 width hides it). Rounded edges replace the rims and keep the faces flat. Finish, lighting and background: Look.
- Poster look — *Rounded edges, no rims, flat faces, metallic finish, poster colours, small gaps*

**Style file**

- Save style (.json)
- Load style…
  A style keeps colours, the cluster, the view options and the tiles you hid, so a figure can be made again exactly.

## Crystal

### Faces

Growth faces and their rates.

**Source**


**Default growth rates**

- Framework links made per growth slice (attachment)
- Lattice spacing (BFDH)
- Rate contrast — *Rates are the model's estimates raised to this power. 1: the model as it is. Below 1 the rates move towards equal (more rounded, block-like crystals, as at high supersaturation); above 1 they spread apart (one or two forms dominate, plates and needles).*
- Highest Miller index (2 / 3 / 4)
  Attachment: a new slice of the face that binds to the crystal with few framework links grows slowly (Hartman–Perdok); it gets the known habits of MOF-5 (cubes), HKUST-1 (octahedra) and ZIF-8 (rhombic dodecahedra). BFDH: a face grows at a rate proportional to 1/d (with the space group's absences). Both are geometric estimates. Rate contrast: how strongly rates follow the estimate (Hartman & Bennema: rate always rises with attachment energy, but how steeply depends on the growth mechanism). The sliders are where chemistry goes in.

**Built from cages**

- Cages across
- Cut away the front to show the inside
- Show this crystal made of its cages
  The tiling's cages inside the predicted shape (current rates), drawn in Tiles. Needs a tiling made from this structure's CIF (crystal frame). Back in Tiles, Cluster → Clear shape returns to the usual cluster.

**Face families Reset rates**

  Rate relative to the default (log scale). Slower faces grow larger.
- Also the families not on the crystal
  Click a face in the view (or a family's name) to pick it out; point at a row to see its faces.

### Shapes

Every shape the face rates can give: try many rates and draw their shape diagram.

**Find the shapes**

  Tries many growth rates for the most important face families and sorts the crystals they give by which faces show. The shape depends only on how the rates compare, so this is the whole range the Faces sliders can reach.
- Families to vary (2 / 3 / 4 / 5 / 6)
- Sets of rates to try (500 (quick) / 2,000 / 8,000)
- A face counts with (at least 5% of the surface / any area) — *Published shape diagrams name a shape by every face on it. 'At least 5%' groups shapes that differ only by a sliver of a face.*
- Find the shapes

**Shape diagram**

- Across
- Up
- Axes (multiples of the model's rates / rate ratios to a reference face) — *Ratios to a reference family's rate are the axes of published shape diagrams (Salvalaglio et al. 2013): the regions then do not depend on the rate model.*
- Reference face
- Colour by (kind of shape / how elongated)
- Lines where a face appears or disappears

**Kinds of shape**

  Click a kind to use its rates (Faces then shows them). Shapes are Wulff constructions from the model's rates: what the faces could do, not a prediction of a real habit.

**Fit a measured crystal**

  The rates whose steady-state shape matches a crystal you measured: give each face's share of the surface, or its length, width and thickness (from microscope images). The fit sets the rates and marks them on the shape diagram with a diamond.
- Measured as (face areas (%) / length, width, thickness)
- Fit

**What came before**

  This map is a shape diagram: crystal habit against the relative growth rates of its faces, as Salvalaglio et al. named it. Growing crystals tend to the steady-state shape these rates set (Snyder & Doherty), and a growth path walks through the shapes that changing the rates can reach, the attainable region (Lovette et al.). Nanocrystal chemists know one line of it: cube to octahedron as the {100}/{111} rate ratio rises.
  The full list, with what each paper should tell us: reading list.

### Surface

The atoms and broken bonds at one face.

**Face**

- Face family
- Termination

**Slab**

- Depth (Å)
- Width (Å)
- Show the surface plane
- Highlight exposed atoms
- Hydrogens
- Broken bonds
- Top
- Side
- Tilted
- Back to shape

**Surface chemistry**


### Grow

A video of the crystal growing, from a nucleus to microns.

**Growth**

- Grow until (it holds a number of unit cells / it reaches a size)
- Unit cells
- Each cell drawn as (its own shape (Wigner–Seitz) / the unit cell's box / its cages (tiling))
- Final size (100 nm / 1 µm / 10 µm / 100 µm)
- Nucleus (unit cells across)
- Block colour (as the face it is under / one colour)

**Rates during growth**

- The rates (stay as in Faces / change gradually, start → end / change at a size)
- At size (nm)

**Video**

- Camera orbit (degrees)
- Up-and-down sweep (degrees)
- Length (s)
- Size (1280 × 720 / 1920 × 1080 / 3840 × 2160 / 1080 × 1080)
- Preview
- Record video
- Stop
- Reset — *Back to the crystal of the Faces panel*

### Style

How the crystal is drawn.

**Look**

- Outline width
- One colour for all faces
- Colour

## Every mode

### Look

Colours, sheen, lighting and background, for every view.

**Finish**

- Glossy
- Satin
- Matte
- Plastic
- Metallic
- Poster
- Flat
- Roughness
- Varnish (clearcoat)
- Reflections
- Metalness
  Applies to atoms, nets, tiles and crystals. Flat: no shading, colours exactly as chosen (schematics, slides).

**Lighting**

- Key light
- Fill light
- Light from (Upper left (default) / Upper right / Front / Above / Side)

**Depth**

- Fog (depth cueing)
- Ambient occlusion
- Shadows
  Fog fades the far side towards the background; ambient occlusion darkens crevices and contacts; shadows come from the key light (try Light from: Above or Side). They help dense clusters and big structures read as 3D. Ambient occlusion is the slowest and is not drawn in vector files.

**Background**

- White
- Transparent
- Light grey
- Slide (dark)
- Black
- Background colour
- Text and scale bar

**Labels**

- Legend
- Face indices
- Scale bar
- Cell axes
- Label size (pt)
- Legend at (Top right / Top left / Bottom right / Bottom left)
  Shown on the view at the size they will have in the saved picture (label size in points at the output size: Export ▸ Picture).

**Check**

- Check colours as (Normal vision / Deuteranopia (green-blind) / Protanopia (red-blind) / Tritanopia (blue-blind) / Greyscale (print))
  Shows the view as seen with a colour-vision deficiency, or in greyscale for print. Saved files keep their colours.
- Interface (Follow the computer / Light / Dark)

**Lines**

- Outlines (tiles, crystal)
- Unit-cell box

**Palette**

- Colours
- Apply to this view
  Recolours the tile types, net vertex types or crystal faces of the current view. Single colours can still be changed in each list.

**Saved looks**

- Save look…
- Load look…
- Reset
  A look file keeps finish, lighting, background, lines and palette, so a set of figures or slides match.

## Menus and toolbar

### File

- Open CIF…: a crystal structure, any space group
- Open tiling…: a scene.json made by the engine
- Open project…: a .moftiler.json saved here: everything as you left it
- Save project: structure, tiling, settings, look and view in one file
- Save cleaned CIF: P1, with your edits listed at the top

### Toolbar under the drawing

- (icon) — *Undo the last clean-up edit (Ctrl/⌘ Z)*
- a b c [111] — *Look along a cell axis*
- a b c [111] — *Look along a cell axis of the structure*
- a b c [111] [110] — *Look along a cell axis*
- 3-fold Face Opposite face — *Look along an axis of the centre tile*
- a b c [111] — *Look along a cell axis*
- Fit — *Fit everything in the view*
- Centre — *Turn about the middle of what is shown. Double-click a point to turn about it instead*
- View ▾ — *What the view shows*
- Hydrogens
- Cell edges
- Orthographic (no perspective)
- Section (cut away part of the view)
- Cut (Facing me (front part) / Along a plane (hkl))
- (h k l)
- Depth
- Up (as it comes / a axis / b axis / c axis)
- Lock direction and scale
  Orthographic: parallel lines stay parallel and scale bars are exact. Lock: the next structures, tilings or crystals are drawn from the same direction at the same scale, so panels compare directly.
- Export ▾ — *Save this view: a picture, a 3D model or a video*
- Picture
- 3D model
- Video
- Methods
- For (This view, 2× sharper / Slide, 16:9 (1920 × 1080 px) / Slide 4K (3840 × 2160 px) / Journal, one column (8.5 cm, 600 dpi) / Journal, two columns (17.8 cm, 600 dpi) / TOC graphic (8.25 × 4.45 cm, 600 dpi) / Poster panel (30 cm, 300 dpi) / Square (2048 × 2048 px) / Custom)
- pixels
- cm
- inches
- Width × height ×
- Resolution dpi
- Keep the view's shape
- Transparent background
- PNG
- SVG
- PDF
- 3D view as (Vector shapes / Embedded image)
- Save PNG
- STL
- GLB
- USDZ
- Longest side mm
- Outlines as thin rods
- Save 3D model
- Spin
- Rock
- Turn (degrees)
- Length (s)
- Size (1280 × 720 / 1920 × 1080 / 3840 × 2160 / 1080 × 1080)
- Labels (as set in Look ▸ Labels)
- Label size (slide pt)
- Preview
- Record MP4
- Stop
  Turns about the view's vertical axis, through the centre of the view. Spin loops seamlessly; Rock swings back and forth. Set up the view, look and labels first; a cluster cut away at the front shows its open side as it turns (Tiles → Cluster).
- This view
- Everything open
- Copy
- Save as .txt
  A methods paragraph for your paper or SI: how the picture was made, with the references to cite (RCSR for net names). It follows what is shown, so set up the view first.

### Tile tools

- Same kind — *Select every shown tile of the same kind*
- Clear
- Show only these — *Hide every other tile*
- With their atoms — *Show only the selected tiles, see-through, with the framework atoms that build them*
- Hide — *Hide the selected tiles (Delete key)*
- Show all — *Bring back every hidden tile*
- (icon) — *Undo the last hide (Ctrl/⌘ Z)*

### Selection tools

- Same label — *Select every atom with the same label*
- Same element — *Select every atom of the same element*
- Fragment — *Select the whole connected fragment*
- Clear
- Size 1.00× — *Ball size of the selected atoms' elements, times the usual (every atom of that element, here and in Tiles)*
- (icon) — *Colour of the selected atoms' elements*
- Occupancy 1 — *Treat the selected atoms as fully occupied*
- Delete — *Delete the selected atoms (Delete key)*
