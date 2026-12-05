# Making figures with mof-tiler

mof-tiler exists to make **figures and slides from crystal structures**: the atoms, the
underlying net, the natural tiling (the cages), the predicted crystal shape, and the chemistry
of a crystal face. It does not need to be a full crystallography package. What matters is
that what it draws is correct and looks good in a paper or a talk.

This guide covers:

1. [For people](#for-people): a single picture, labels, vector files, matched views, and the
   figure composer.
2. [For agents and scripts](#for-agents-and-scripts): the same features as API calls, and a
   headless driver.
3. [Limits](#limits): what the vector output approximates.

![Three predicted NU-1000 crystals drawn with the view locked, so sizes compare directly](img/figure-nu1000-lock.png)

*Composed in the app at Nature's two-column width. The panels show NU-1000 (csq net) as
predicted, with {001} growth slowed ×0.3, and with it sped up ×3. The view was locked, so
all three are drawn from the same direction at the same scale. Letters, captions, legends
and Miller indices (with overbars) are added automatically.*

---

## For people

### 1. Set up a view

Open a CIF (**Atoms**), or a tiling made by the engine (**Tiles**). **Net** shows the
topology and **Crystal** shows the predicted shape. Then:

- In **Crystal**, use the **⊥** button next to a face family to see that face's surface
  chemistry.
- The **Look** step sets colours, sheen, lighting and background for every view.
- The buttons along the bottom set the viewing direction (a, b, c, [111], or the 3-fold axis
  of a cage).

### 2. Labels drawn for you

Open **Image ▾**. The checkboxes there turn on labels:

| Label | Shown in | What it is |
|---|---|---|
| Legend | Atoms, Tiles, Crystal, Surface | Element colours; tile types as face symbols ([4⁶.6⁸]); face families with their share of the surface; broken bonds on a surface |
| Face indices | Crystal | (hkl) on each face turned towards you, with bars over negative indices; skipped where the face is too small for the text |
| Scale bar | Atoms, Tiles (crystal frame), Surface | A 1, 2 or 5 × 10ⁿ length in Å or nm |
| Cell axes | Atoms, Net, Tiles, Crystal | a, b and c as seen from the current direction |

The labels appear on the view straight away, at the size they will have in the saved file. The
**Label size** is in points at the output size, so 7 pt stays 7 pt on a journal page. Choosing
an output size (for example *Journal, one column*) sets a sensible label size.

### 3. Save one picture: PNG, SVG or PDF

In **Image ▾**, choose the size (journal column, slide, poster, or any size in px, cm or
inches), the format, and **Save**.

- **PNG**: the rendered 3D view, with the labels drawn on it and the resolution (dpi)
  stored in the file.
- **SVG / PDF**: vector files. Choose how the 3D view is stored:
  - **Vector shapes** turns tiles, crystal faces, outlines, atoms (shaded circles) and bonds
    (shaded sticks) into real shapes. They stay sharp at any size, and you can recolour or
    delete pieces in Illustrator or Inkscape.
  - **Embedded image** keeps the exact 3D rendering as a picture inside the file.

  Either way, the labels are real text.

### 4. Views that compare: orthographic and lock

Both settings are in **View ▾**:

- **Orthographic (no perspective).** Parallel edges stay parallel, which is the usual way to
  draw crystallographic views, and scale bars are exact across the whole picture. In
  perspective, the scale bar is correct at the centre of the view.
- **Lock direction and scale.** Every structure, tiling or crystal you draw next keeps the
  current viewing direction and the same Å per centimetre. Use it to compare a series of
  MOFs, or a crystal grown under different conditions. Without it, every view is fitted to
  the window and real size differences are hidden. Pressing a direction button while locked
  changes the direction but keeps the scale.

### 5. The figure composer

1. Set up a view and press **Add to figure**. It becomes the next panel (a, b, c, …). Repeat
   for each panel. You can change structure, mode or rates between panels.
2. Press **Figure** to open the composer:
   - **For:** the journal or slide size: ACS, RSC, Nature, Science, Cell Press (one or two
     columns), or a 16:9 or 4:3 slide. This sets the width, letter style and text sizes.
   - **Columns, gap, panel shape:** the grid. The panel shape applies to views added
     afterwards; **Retake** replaces a panel with the current view.
   - **Panel letters:** a / A / (a) / a), size, bold, above the panel or in its corner.
   - **Captions** under panels, and a **slide title**.
   - **Labels on panels:** the same labels as above. They are drawn per panel at the figure's
     text size.
   - **Panels:** reorder, caption, remove, or switch each panel between **Vector** and
     **Image**. Tiles and crystal shapes default to vector; atoms and surfaces default to
     image.
3. Save the figure as **PDF** or **SVG** for the journal or for editing, or as **PNG** at
   300 / 600 / 1200 dpi.
4. **Methods text** gives a draft methods paragraph per panel for the supporting
   information. It names the net and tiling signature, the morphology model and any rate
   changes, the surface termination, and the methods to cite (full references in
   [REFERENCES.md](REFERENCES.md)). Check it before using it.

Journal widths come from the publishers' guidelines:

| Journal | One column | Two columns |
|---|---|---|
| ACS | 8.25 cm | 17.78 cm |
| RSC | 8.3 cm | 17.1 cm |
| Nature | 89 mm | 183 mm |
| Science | 5.7 cm | 12.1 / 18.4 cm |
| Cell Press | 8.5 cm | 17.4 cm |

### 6. Turntable videos (Video ▾)

Any view can be recorded turning about its own vertical axis, through the centre of the view:

- **Spin** turns 360° (or any angle) and loops seamlessly.
- **Rock** swings back and forth.

You set the length and size (720p up to 4K, or square). The labels turn with the view. The
file is an MP4 of exactly the set length, ready for PowerPoint or Keynote. **Preview** plays
it in the window first. For a cut-away cluster, untick **Tiles → Cluster → Cut away the front
half**, or you will see its open side as it turns. Growth videos are separate (**Crystal →
Grow**).

### 7. Depth: fog, ambient occlusion, shadows (Look → Depth)

- **Fog** fades the far side towards the background, so the front reads first.
- **Ambient occlusion** darkens crevices and contacts, so packed cages and atoms look solid.
- **Shadows** are cast by the key light. They are most visible with **Light from: Above** or
  **Side**.

All three apply to the view, PNGs, figure image panels and videos. Fog also tints vector
files. Ambient occlusion and shadows need the rendered image, so use an image panel or a PNG
to keep them.

### 8. Projects (File ▾)

**Save project** writes one `.moftiler.json` file. It holds the structure (with its clean-up
history, so undo still works), the tiling, every panel and menu setting, the look, labels,
camera, projection and lock, the crystal rates, the surface being shown, and the figure's
panels and layout. **Open project** puts everything back as it was, so a figure can be
changed months later or handed to a colleague. Licensed CIFs end up inside the project
file, so share it under the same terms as the CIF.

### Tips

- For a series (MOF A vs B, or rates before and after a modulator), set one view, turn on
  **Lock**, then add each case as a panel.
- **Look → Flat** with **Okabe–Ito** colours gives clean, colour-blind-safe schematics that
  stay small as vector files.
- Dark slide backgrounds: choose **Look → Slide (dark)**, and in the composer set
  **Background → As in Look**. Panels are captured with transparent backgrounds, so they sit
  on any colour.
- A **Look** file and a **Style** file (Tiles → Export) save your settings, so a figure can
  be made again months later.

---

## For agents and scripts

Every feature above is a call on `window.mofTilerAPI` in the page. The calls return plain
data, and files come back as base64 (no download dialogs). `mofTilerAPI.help()` lists the
calls.

### Headless driver

`tools/mof_tiler.py` starts the app in headless Chrome. It needs Python with Playwright and
Chrome or Chromium. It runs a list of steps and writes every returned file:

```bash
python tools/mof_tiler.py steps.json --out figs/
```

```json
[["openCIFUrl", "local/UiO-66_cleaned.cif"],
 ["labels", {"legend": true, "scale": true, "faces": true, "fontPt": 7}],
 ["view", {"along": [1, 1, 0], "ortho": true}],
 ["figure.set", {"target": "acs2", "columns": 3, "aspect": "1:1"}],
 ["figure.add", {"caption": "UiO-66 framework"}],
 ["openTiling", "local/UiO-66_cleaned.tiles.json"],
 ["tiles", {"shells": 1}],
 ["figure.add", {"caption": "natural tiling (fcu)"}],
 ["mode", "crystal"],
 ["figure.add", {"caption": "predicted crystal"}],
 ["surface", "{111}", {"view": "tilt"}],
 ["figure.add", {"caption": "{111} surface"}],
 ["figure.export", "pdf", {"save": "uio66.pdf"}],
 ["figure.methods"]]
```

A step is `[method, arg, …]`. A final `{"save": "name"}` writes the returned file. Relative
paths are served from `app/`. Absolute paths to CIFs or tiling files are read by the driver
and passed in. Keep licensed CIFs (for example from the CSD) in `app/local/`, which git
ignores.

From Python:

```python
from mof_tiler import MofTiler            # tools/ on sys.path
with MofTiler() as app:
    app.call("openTiling", "examples/nun.json")
    app.call("view", {"tileAxis": "vertex", "ortho": True})
    app.call("labels", {"legend": True})
    app.save("picture", "svg", {"w": 2000, "h": 2000, "vector": True}, out="nun.svg")
    print(app.call("methods"))
```

### Calls

| Call | Does |
|---|---|
| `state()` | What is loaded and shown, view (ortho, lock, height in Å), labels, figure |
| `openCIF(text, name)`, `openCIFUrl(url)` | Load a structure (Atoms) |
| `openTiling(scene or url)` | Load a tiling from the engine (Tiles) |
| `mode('atoms'│'net'│'tiles'│'crystal')` | Switch mode (Crystal waits for the shape) |
| `view({along, tileAxis, ortho, lock, fit})` | `along`: [u,v,w] or 'a'/'b'/'c'; `tileAxis`: 'vertex' (3-fold), 'face', 'antiface' |
| `tiles({shells, cutFront, centerType, shrink, bulge, edgeWidth, tileOpacity, hidden, colors})` | Tiling cluster and style |
| `atoms({style, hydrogens, cells, cellEdges})` | Atom drawing |
| `crystal({model, rates, oneColor})` | Morphology model ('bfdh' or 'net') and per-family rate multipliers, e.g. `{"{001}": 0.3}` |
| `surface(family, {termination, view})` | Surface chemistry of a face family |
| `look({...})` | Finish, background, palette, colours (`app/look.js`) |
| `labels({legend, faces, scale, axes, fontPt, legendPos})` | Labels on pictures |
| `picture(fmt, {w, h, dpi, vector, transparent})` | One picture: PNG, SVG or PDF |
| `figure.set({...})`, `figure.targets()` | Composer settings and the list of journal and slide sizes |
| `figure.add({caption, render})` → index | Capture the current view as the next panel |
| `figure.list()`, `figure.remove(i)`, `figure.clear()` | Manage panels |
| `figure.export(fmt, {dpi})` | The composed figure: PDF, SVG or PNG |
| `figure.methods()`, `methods()` | Methods paragraphs (per panel, or for the current view) |
| `video({motion, degrees, seconds, fps, w, h, labels, labelPt})` | Turntable MP4 of the current view (`motion`: 'spin' or 'rock') |
| `project.save()`, `project.data()`, `project.open(text │ object │ url)` | Save or reopen everything |

Older objects still work: `mofTiler` (the viewer), `mofTilerCrystal`, `mofTilerSurface`,
`mofTilerGrowth` (growth videos, see `engine/test/growth_video.py`) and `mofTilerUI`.

**Notes for agents**

- Calls wait for slow work (bond finding, tiling, face finding) to finish before they
  return.
- Large tilings are computed by the Julia engine beforehand
  (`engine/bin/moftiler.jl cif …`). The app only draws them.
- Check `state()` after loading. If `loaded.tiling` is null, there is no tiling to show.

---

## Limits

- **Vector shapes are a projection.** Tile faces are flat (the face bulge is dropped), and
  shapes are drawn back to front. Overlapping see-through tiles or a surface plane cutting
  through atoms can be ordered slightly wrongly; use **Embedded image** for those panels.
- **Vector shading is approximate.** One light, a gradient per sphere and stick, and no
  reflections, ambient occlusion or shadows (fog is kept). For the glossy look, use PNG or an
  image panel.
- **Fonts.** PDFs use the standard Helvetica fonts without embedding them (every PDF reader
  has them). If a journal insists on embedded fonts, open the PDF in Illustrator or Inkscape
  and save it again, or submit the PNG.
- **Scale bars** are exact in orthographic views. In perspective they are correct at the
  centre of the view. Tilings in the ideal (symmetric) frame have no scale bar, because their
  units are not Å.
