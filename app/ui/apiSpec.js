// The calls of window.mofTilerAPI, described once. This file is plain data (no page code), so
// the app uses it for help() and for checking arguments, and tools/gen_api_docs.mjs turns it
// into docs/API.md. Every call of the API must have an entry here (scripts/check.sh checks).
//
// Entry: { name, args: [{name, type, values?, default?, desc}], options: {key: {type, values?,
// default?, desc}} (the last argument, an object), returns, needs, sync, desc, example }.
// Types: 'string' 'number' 'integer' 'boolean' 'array' 'object' 'vec3' (three numbers), or
// several joined by '|'. needs: what must be open first ('structure', 'tiling', 'crystal',
// 'something'); the call then fails with a message saying how to open it.

const B = 'boolean', N = 'number', I = 'integer', S = 'string';
const opt = (type, desc, extra = {}) => ({ type, desc, ...extra });

export const FINISH_NAMES = ['glossy', 'satin', 'matte', 'plastic', 'metallic', 'poster', 'flat'];
export const BG_NAMES = ['white', 'transparent', 'light', 'slide', 'black'];
export const PALETTE_KEYS = ['classic', 'okabeIto', 'pastel', 'bold', 'ocean', 'earth', 'grey'];

export const API_SPEC = [
  // ---------------------------------------------------------------- reading what is there
  { name: 'help', sync: true, group: 'Start here',
    args: [{ name: 'call', type: S, optional: true, desc: 'a call name for its details' }],
    returns: 'text', desc: 'Lists the calls, or describes one call: its arguments, options, defaults and an example.',
    example: ['help', 'view'] },
  { name: 'state', sync: true, group: 'Start here',
    returns: '{mode, loaded: {structure, tiling, signature, crystal}, structure: {atoms, formula, cifFormula, matchesCif, unresolved}, view: {ortho, locked, heightAngstrom, kind}, labels, crystalFamilies, busy}',
    desc: 'What is open and how it is shown. Call it after every step that matters, and before deciding what to do next.',
    example: ['state'] },

  // ---------------------------------------------------------------- opening
  { name: 'openCIF', group: 'Open',
    args: [{ name: 'text', type: S, desc: 'the CIF text (the Python driver also takes an absolute path)' },
           { name: 'name', type: S, optional: true, default: 'structure.cif', desc: 'file name, used in output names' }],
    returns: 'state()', desc: 'Opens a crystal structure in Atoms mode and lists what needs cleaning up.',
    example: ['openCIF', '/abs/path/UiO-66.cif'] },
  { name: 'openCIFUrl', group: 'Open',
    args: [{ name: 'url', type: S, desc: 'a path relative to app/ (e.g. local/x.cif), or an absolute path with the Python driver' }],
    returns: 'state()', desc: 'Opens a CIF by URL or path.', example: ['openCIFUrl', 'examples/NU-1000-csq-net.cif'] },
  { name: 'openTiling', group: 'Open',
    args: [{ name: 'scene', type: 'string|object', desc: 'a *.tiles.json made by the engine, as a URL/path or the parsed object' }],
    returns: 'state()', desc: 'Opens a tiling made earlier (Tiles mode). Use it to skip tile() when the tiling already exists.',
    example: ['openTiling', 'examples/nun.json'] },
  { name: 'project.open', group: 'Open',
    args: [{ name: 'project', type: 'string|object', desc: 'a project file (*.moftiler.json) as text, object or URL' }],
    returns: 'state()', desc: 'Restores everything a project file holds: structure, edits, tiling, look, labels, view.' },

  // ---------------------------------------------------------------- preparing
  { name: 'cleanup', group: 'Prepare', needs: 'structure',
    args: [{ name: 'how', type: S, values: ['suggested', 'none'], default: 'suggested', desc: "'suggested' applies the usual clean-up" }],
    options: { keepH: opt(B, 'when a disorder group or low-occupancy site is removed, keep its hydrogens that are bonded to kept atoms (hydroxyls, water); false: they go with their group', { default: true }) },
    returns: '{edits: [text], unresolved: [kind], atoms}',
    desc: 'Keeps the major part of each disorder (for a group disordered about a symmetry element, PART -n, one orientation), keeps atoms at ≥ 0.5 occupancy, removes loose molecules. Every edit is listed and can be undone in the app. `unresolved` must be empty before tile(); compare state().structure.formula with cifFormula.',
    example: ['cleanup', 'suggested', { keepH: true }] },
  { name: 'tile', group: 'Prepare', needs: 'structure',
    returns: 'state() (loaded.signature is set when it worked)',
    desc: 'Finds the natural tiling of the open structure with the Julia engine (needs tools/server.py, which the Python driver starts, and scripts/setup.sh run once). Seconds to minutes the first time; cached after. Stays in the mode it was called from: tiles(), apertures() and cagesCrystal() open Tiles mode.',
    example: ['tile'] },
  { name: 'pores', group: 'Prepare', needs: 'structure',
    options: { show: opt(B, 'draw the pores as see-through spheres', { default: false }),
               opacity: opt(N, 'pore sphere opacity, 0.05–1', { default: 0.2, min: 0.05, max: 1 }),
               size: opt(N, 'draw the spheres at this fraction of their measured size (0.3–1), so the framework shows in front; the diameters reported do not change', { default: 1, min: 0.3, max: 1 }),
               colors: opt('array', 'colour per pore kind, largest first, e.g. ["#f5b700", "#3fa7f5"]'),
               hidden: opt('array', 'pore kinds (indices from the result) not drawn; [] shows all', { default: [] }),
               compute: opt(B, 'find the pores without drawing them', { default: false }) },
    returns: '[{i, diameter, perCell, color, shown, cage}]', desc: 'Largest empty spheres to the van der Waals surfaces (Bondi radii), found on a grid and refined off it, so pores the same by symmetry come out the same size. cage: the tile type each pore kind sits in, once a tiling has been found from this structure. Drawn in Atoms mode, and inside tiles shown with their framework.',
    example: ['pores', { show: true, opacity: 0.2 }] },

  { name: 'apertures', group: 'Prepare', needs: 'tiling',
    options: { show: opt(B, 'draw the windows between the cages shown', { default: false }),
               style: opt(S, "'pipe': each window a pipe as wide as its pore-limiting diameter, centred at its narrowest point, across the gap between the two tiles (a disc where they touch); 'opening': the free area itself (the region of the shared face clear of the atoms), flat in the face; 'channel': old name of 'pipe'", { values: ['pipe', 'opening', 'channel'], default: 'pipe' }),
               rings: opt(B, "with pipes, outline each window's ring on the tiles' faces in the window's colour", { default: true }),
               necks: opt(B, 'also a tapered pipe from the pore of the cages on either side to each window, and those pores drawn: the void network as balls and pipes (cages with no pore inside get none)', { default: false }),
               hidden: opt('array', 'window kinds not drawn: indices from the result, or ring sizes such as "4-ring"; [] shows all', { default: [] }),
               colors: opt('array', 'colour per window kind (in the order of the result)'),
               neckColor: opt(S, "neck colour: as its window ('window'), as its pore ('pore'), or one colour ('#hex')", { default: 'window' }),
               outer: opt(B, 'with several tiles shown, also the windows on the outside of the cluster, to cages not drawn (one tile alone shows all its windows)', { default: false }),
               opacity: opt(N, 'opacity of the windows and necks, 0.1–1', { default: 1, min: 0.1, max: 1 }) },
    returns: '[{i, ring, between, diameter, range, long, short, area, perCell, nodeSpan: {along, across, acrossMin}, pucker, puckered, planes, color, shown}]',
    desc: 'The windows between neighbouring cages of a tiling found from the open structure. For each face two tiles share, in its plane and inside its ring: the region clear of the atoms\' van der Waals surfaces (Bondi radii, rigid framework), drawn true to size as a pipe of the pore-limiting diameter across the gap between the two tiles (style pipe) or as the free area itself (style opening); diameter, the largest sphere that passes (pore-limiting diameter); long and short, the widest and narrowest spans of the opening a 1 Å probe sweeps; area, the free area (Å²). Grouped by ring size and the two cage types. Drawn in Tiles mode; lower the tile opacity to see them; show: false turns them all off. nodeSpan: distances between the net\'s nodes along the window\'s ring and across it (Å), for matching an additive that bridges two nodes; planes: the lattice planes the windows lie in; pucker: how far (Å) the ring\'s nodes lie off its plane, and puckered: more than 1 Å, where the flat-slice diameter is approximate (the true narrowest point through the window may lie off that plane).',
    example: ['apertures', { show: true, necks: true, hidden: ['4-ring'] }] },

  // ---------------------------------------------------------------- showing
  { name: 'mode', group: 'Show',
    args: [{ name: 'mode', type: S, values: ['atoms', 'net', 'tiles', 'crystal'], desc: 'which drawing' }],
    returns: 'state()', desc: 'Switches between the structure (atoms), its net, its tiling and its predicted crystal.',
    example: ['mode', 'tiles'] },
  { name: 'view', group: 'Show', needs: 'something',
    options: { center: opt('boolean|vec3', 'turn about the middle of what is shown (true), or about a point [x, y, z] in Å; the view moves so that point is in the middle'),
               along: opt('string|vec3', "look down a crystal direction: 'a', 'b', 'c' or [u, v, w]", { values: ['a', 'b', 'c'] }),
               tileAxis: opt(S, "Tiles mode: look down a rotation axis of the centre tile. 'vertex': its 3-fold axis (the classic view), or its highest-order axis; 'twofold' / 'threefold' / 'fourfold' / 'sixfold': an axis of that order; 'face': through the middle of its largest face; 'antiface': the same axis from the other side", { values: ['vertex', 'twofold', 'threefold', 'fourfold', 'sixfold', 'face', 'antiface'] }),
               up: opt('string|vec3', "which crystal direction points up on screen: 'a', 'b', 'c' or [u, v, w] (its part across the line of sight); null for the default", { values: ['a', 'b', 'c'] }),
               ortho: opt(B, 'orthographic projection (no perspective): use it with a scale bar or pictures to compare'),
               lock: opt(B, 'keep this direction and scale for the next pictures (a matched series)'),
               fit: opt(B, 'frame the drawing to fill the view') },
    returns: '{ortho, locked, heightAngstrom, kind}', desc: 'Sets the viewing direction and projection. A direction also frames the drawing tightly.',
    example: ['view', { along: 'c', ortho: true }] },
  { name: 'atoms', group: 'Show', needs: 'structure',
    options: { style: opt(S, 'how atoms are drawn', { values: ['ballstick', 'stick', 'spacefill'], default: 'ballstick' }),
               hydrogens: opt(B, 'draw hydrogens', { default: false }),
               cells: opt('vec3', 'unit cells along a, b, c, e.g. [2, 2, 1]', { default: [1, 1, 1] }),
               cellEdges: opt(B, 'draw the unit-cell box', { default: true }),
               atomScale: opt(N, 'ball size, a fraction of each atom\'s radius', { default: 0.35, min: 0.15, max: 0.8 }),
               bondRadius: opt(N, 'bond thickness (Å)', { default: 0.16, min: 0.05, max: 0.4 }),
               colors: opt('object', "element colours, e.g. {'Cu': '#2f6fd6'}; null restores an element's default"),
               sizes: opt('object', "ball size per element, times the usual (0.2–4), e.g. {'Zr': 1.6, 'C': 0.8}; null or 1 restores it. Also inside tiles and on crystal surfaces"),
               hiddenElements: opt('array', "elements not drawn, with their bonds, e.g. ['O']; [] shows all (hydrogens also follow hydrogens)", { default: [] }),
               bondColor: opt('string', "one colour for all bonds ('#hex'); null: each half in its atom's colour", { default: null }) },
    returns: 'state()', desc: 'How the structure is drawn (Atoms mode, and the atoms inside tiles). Changing cells keeps the viewing direction.',
    example: ['atoms', { hydrogens: true, cells: [2, 2, 1] }] },
  { name: 'tiles', group: 'Show', needs: 'tiling',
    options: { shells: opt(I, 'centre tile plus this many shells of neighbours (0: the whole cluster)', { default: 0 }),
               cutFront: opt(B, 'drop the tiles in front of the centre tile (for the current viewing direction), to see inside', { default: true }),
               centerType: opt(I, 'tile type at the centre', { default: 0 }),
               shrink: opt(N, 'tile size towards its centre (gaps between tiles)', { default: 0.88 }),
               bulge: opt(N, 'how much faces bow outwards', { default: 0.2 }),
               bevel: opt(N, 'rounded edges and corners: 0 sharp, 0.1-0.3 rounded (faces stay flat, no rims)', { default: 0, min: 0, max: 0.45 }),
               poster: opt(B, 'the poster look in one go: bevel 0.12, no rims, flat faces, shrink 0.95, the poster finish, poster colours; later options in the same call override it'),
               edgeWidth: opt(N, 'outline width, pixels', { default: 2 }),
               tileOpacity: opt(N, 'below 1, tiles are see-through', { default: 1 }),
               showAtoms: opt(B, 'draw the atoms inside the shown tiles', { default: false }),
               radius: opt(N, 'cluster radius when shells is 0, in tile sizes', { default: 1.6 }),
               hidden: opt('array', 'tile types (indices) not drawn', { default: [] }),
               colors: opt('array', 'colour per tile type, e.g. ["#2e9e45", "#f2e400"]'),
               typeShells: opt('object', '{type: n}: with shells, draw this type only up to shell n'),
               hiddenTiles: opt('array', 'single tiles not drawn, by key ("3@0,1,0": tile index @ cell shift), as the result lists them'),
               atomTiles: opt('string|array', "with showAtoms, which tiles get the framework: 'all', 'centre', or a list of tile type indices and tile keys", { default: 'all' }),
               atomMargin: opt(N, 'with atomTiles other than all: how far (Å) outside a tile\'s faces its atoms may reach; more brings whole nodes and linker rings', { default: 1.5, min: 0, max: 5 }),
               pack: opt(B, 'one tile of each kind (not hidden), joined face to face as one piece, to see how they pack (in place of shells)', { default: false }),
               outlineColor: opt(S, "colour of the tiles' rims (outlines): '#hex'; 'tile' for each tile's own colour, darker; null for the Look's outline colour (the default). edgeWidth sets their width, 0 for none", { default: null }),
               clipShape: opt('array|object', 'planes [{n, d}]: draw only tiles inside (set by cagesCrystal)') },
    returns: '{types: [{i, symbol, color}], shownCount, shown: [{key, type, shell, distance}]}', desc: 'How the tiling is drawn (opens Tiles mode). shown lists the tiles drawn (up to 300), centre first, by key for hiddenTiles and atomTiles.',
    example: ['tiles', { shells: 1, cutFront: false, showAtoms: true, tileOpacity: 0.4 }] },
  { name: 'net', group: 'Show', needs: 'tiling',
    options: { cells: opt('vec3', 'unit cells along a, b, c', { default: [1, 1, 1] }),
               vertexSize: opt(N, 'vertex size', { default: 0.07, min: 0.02, max: 0.25 }),
               edgeSize: opt(N, 'edge thickness', { default: 0.025, min: 0.005, max: 0.08 }),
               edgeColor: opt(S, "edge colour ('#hex')", { default: '#7a7f87' }),
               vertexColors: opt('object', "colour per vertex type, e.g. {'1': '#e07a1f'}; the result lists the types"),
               edges: opt(S, 'edges whole inside the cells, or every edge as a stub', { values: ['inside', 'stubs'], default: 'inside' }),
               cellEdges: opt(B, 'draw the unit-cell box', { default: true }),
               atoms: opt(B, 'draw the structure\'s atoms behind its net (needs that structure open)', { default: false }),
               atomOpacity: opt(N, 'opacity of those atoms', { default: 0.3, min: 0.05, max: 1 }) },
    returns: '{net, sameGraph, vertexTypes: [{type, color}]}', desc: 'How the nets are drawn (opens Net mode): the net found in the structure beside its reference (RCSR) drawing.',
    example: ['net', { cells: [2, 2, 2], edgeColor: '#444444' }] },
  { name: 'crystal', group: 'Show', needs: 'structure|tiling',
    options: { model: opt(S, "growth rates from the framework links made per growth slice ('net', an attachment-energy estimate) or from interplanar spacing ('bfdh')", { values: ['net', 'bfdh'], default: 'net' }),
               contrast: opt(N, "rate contrast n: the model's rates raised to the power n; 1 = as the model gives them, below 1 towards equal rates (rounder crystals), above 1 more extreme habits", { default: 1, min: 0, max: 3 }),
               rates: opt('object', "relative growth rate per face family, e.g. {'{111}': 0.5} (slower grows larger)"),
               oneColor: opt('string|boolean', "one colour for all faces ('#hex'), or false for a colour per family"),
               colors: opt('object', "colour per face family, e.g. {'{111}': '#e07a1f'}"),
               hidden: opt('array', "face families left open (outline only), e.g. ['{100}'], to see the others behind; [] fills all", { default: [] }) },
    returns: '{source, from, families: [{label, hkl, d, rate, surfacePercent}]}', desc: 'The predicted crystal shape (opens Crystal mode), from the open structure\'s atoms (source "structure"), or from the net when only a tiling is open (source "net"). Families are listed largest first. Fails on a face family the crystal does not have, and names those it has.',
    example: ['crystal', { model: 'net', rates: { '{100}': 0.5 } }] },
  { name: 'shapes', group: 'Show', needs: 'structure|tiling',
    options: { families: opt(I, 'how many face families to vary (the most important by the model)', { default: 5, min: 2, max: 8 }),
               samples: opt(I, 'how many sets of rates to try', { default: 2000, min: 50, max: 50000 }),
               count: opt(S, "a face counts on a shape with at least 5% of the surface ('share') or with any area ('any', as in published shape diagrams)", { values: ['share', 'any'], default: 'share' }),
               axes: opt(S, "the map's axes: multiples of the model's rates ('mult') or rate ratios to a reference family ('ratio')", { values: ['mult', 'ratio'], default: 'mult' }),
               reference: opt(S, "reference family for ratio axes, e.g. '{100}' (default: the most important family not on an axis)"),
               use: opt(I, 'then use the rates of this kind (0 = the most common) for the crystal shown') },
    returns: '{varied, samples, kinds: [{families, share, habit, elongation, rates}]}', desc: 'Every kind of crystal shape the face rates can give: varies the rates of the most important families (each ×0.1 to ×10, others as set), computes each Wulff shape and sorts them by which families show (at least 5% of the surface, or any area with count \'any\'). share: the fraction of the rates tried that give the kind; habit: rod, plate or block; elongation: longest over shortest main axis (median); rates: a set of rates that gives it. Kinds met in under 0.5% of the tries are left out. The app also draws a map of two families\' rates.',
    example: ['shapes', { families: 4, samples: 1000, use: 0 }] },
  { name: 'fitCrystal', group: 'Show', needs: 'structure|tiling',
    options: { areas: opt('object', "measured share of the surface per face family, in percent, e.g. {'{100}': 70, '{111}': 30}; families left out are taken as absent"),
               dims: opt('array', 'measured length, width and thickness (any unit; only their ratios count), e.g. [975, 415, 240]') },
    returns: '{rates, areas, dims, error}', desc: 'Finds growth rates whose steady-state (Wulff) shape matches a measured crystal, and shows it (Frank–Chernov: the shape gives the relative rates back). Give areas or dims. rates: the multipliers found (many rate sets can give one shape; this is one); areas: the fitted shape\'s surface shares (%); dims: its length : width : thickness, scaled to length 1; error: the misfit. The diamond on the Shapes map marks it.',
    example: ['fitCrystal', { areas: { '{100}': 70, '{111}': 30 } }] },
  { name: 'surface', group: 'Show', needs: 'crystal',
    args: [{ name: 'family', type: S, desc: "a face family the crystal has, e.g. '{111}' or '111'" }],
    options: { termination: opt(I, 'which cut through the cell (0 = the first listed)'),
               view: opt(S, 'look at the face from above, the side or at a tilt', { values: ['top', 'side', 'tilt'] }),
               cutColor: opt(S, "colour of the broken-bond marks ('#hex')", { default: '#d81bd8' }) },
    returns: '{terms: [{label, cost, metalPerNm2, ligandPerNm2}], cuts: [{pair, perNm2}], exposed: [[element, count]]}', desc: 'The atoms at one crystal face, broken bonds marked. terms are the possible cuts, cheapest first (cost: bonds broken per cell area); cuts, the bonds broken by the one shown; exposed, the atoms with a broken bond on top. The view keeps its own orientation (Up does not apply).',
    example: ['surface', '{111}', { view: 'tilt' }] },
  { name: 'section', group: 'Show', needs: 'something',
    options: { on: opt(B, 'cut away part of the view'),
               along: opt('string|vec3', "cut across the viewing direction ('view') or a plane [h, k, l]", { values: ['view'] }),
               depth: opt(N, 'where the cut is, -1 (back) to 1 (front)', { min: -1, max: 1 }) },
    returns: '{on}', desc: 'A cutaway of any view: whole tiles, atoms and pore spheres are removed when their centre is in front of the cut (depth 0 is through the middle of what is drawn). A pore centred on the cut stays: cavities often sit on the middle of a cell, so move the cut a little (depth -0.1) to remove the front layer.',
    example: ['section', { on: true, along: 'view', depth: 0 }] },
  { name: 'cagesCrystal', group: 'Show', needs: 'tiling',
    options: { across: opt(I, 'cages across the crystal', { default: 6 }), cut: opt(B, 'cut the crystal open at the front', { default: false }) },
    returns: '{tiles}', desc: 'The predicted crystal shape built from the cages of the tiling (Tiles mode; the tiling must come from this structure).',
    example: ['cagesCrystal', { across: 8, cut: true }] },

  // ---------------------------------------------------------------- style
  { name: 'look', group: 'Style',
    options: { finish: opt(S, 'surface finish', { values: FINISH_NAMES, default: 'glossy' }),
               bg: opt(S, 'background preset', { values: BG_NAMES, default: 'white' }),
               palette: opt(S, 'colours of tile types, net vertex types and face families', { values: PALETTE_KEYS, default: 'classic' }),
               fog: opt(N, 'depth cue: far parts fade, 0–1', { default: 0, min: 0, max: 1 }),
               ao: opt(N, 'ambient occlusion: shade crevices, 0–1 (PNG only)', { default: 0, min: 0, max: 1 }),
               shadows: opt(N, 'shadows from the key light, 0–1 (PNG only)', { default: 0, min: 0, max: 1 }),
               background: opt(S, "background colour '#hex'"), transparent: opt(B, 'transparent background in pictures'),
               text: opt(S, "label colour '#hex'"), outline: opt(S, "outline colour of tiles and crystals '#hex'"),
               cellLines: opt(S, "unit-cell box colour '#hex'"),
               key: opt(N, 'key light strength', { default: 1.4 }), fill: opt(N, 'ambient light', { default: 0.25 }),
               lightDir: opt('vec3', 'key light direction (moves with the camera)'),
               roughness: opt(N, 'finish detail'), clearcoat: opt(N, 'finish detail'), clearcoatRoughness: opt(N, 'finish detail'),
               env: opt(N, 'finish detail: reflections'), metalness: opt(N, 'finish detail'), flat: opt(B, 'no shading at all') },
    returns: 'the whole look', desc: 'Finish, background, palette and depth cues. One look is shared by every mode.',
    example: ['look', { finish: 'glossy', bg: 'white', palette: 'okabeIto', ao: 0.6 }] },
  { name: 'labels', group: 'Style', sync: true,
    options: { legend: opt(B, 'colour key', { default: true }), faces: opt(B, 'Miller indices on crystal faces', { default: true }),
               scale: opt(B, 'scale bar (best with ortho)', { default: true }), axes: opt(B, 'cell axes a, b, c', { default: false }),
               fontPt: opt(N, 'label size in points at the final size: 7–8 journal, 14–18 slide (starts at 12; the Export size presets set it)', { default: 12 }),
               legendPos: opt(S, 'legend corner', { values: ['tr', 'tl', 'br', 'bl'], default: 'tr' }) },
    returns: 'the label settings', desc: 'Labels drawn into pictures. Pictures make room for them by moving the drawing.',
    example: ['labels', { legend: true, scale: true, fontPt: 8 }] },
  { name: 'see', group: 'Style', sync: true,
    args: [{ name: 'kind', type: S, values: ['', 'deuter', 'protan', 'tritan', 'grey'], default: '', desc: "colour-vision preview of the screen ('' for normal); files keep their colours" }],
    returns: 'the preview shown', desc: 'Check that colours are told apart by colour-blind readers and in greyscale.', example: ['see', 'grey'] },

  // ---------------------------------------------------------------- saving
  { name: 'picture', group: 'Save', needs: 'something',
    args: [{ name: 'fmt', type: S, values: ['png', 'svg', 'pdf'], default: 'png', desc: 'file format' }],
    options: { w: opt(I, 'width, pixels'), h: opt(I, 'height, pixels'), dpi: opt(N, 'resolution: with w and h it sets the physical size and so the label size. Always give it (the Export menu starts at 144)', { default: 144 }),
               vector: opt(B, 'SVG/PDF as shapes (true) or an embedded image (false; keeps see-through tiles and pores, ambient occlusion, shadows). Not given: shapes, unless the view has any of those'),
               transparent: opt(B, 'transparent background') },
    returns: '{name, type, bytes, info: {widthCm, heightCm, dpi, fontPt, vector}, base64}', desc: 'One picture of the current view with its labels. Give w, h and dpi together: the physical size is w/dpi by h/dpi inches, and labels are sized in points at that size (1960 px at 600 dpi = an 8.3 cm journal column). The Python driver writes the file with {"save": "file"}.',
    example: ['picture', 'png', { w: 1960, h: 1960, dpi: 600 }] },
  { name: 'model', group: 'Save', needs: 'something',
    args: [{ name: 'fmt', type: S, values: ['stl', 'glb', 'usdz'], default: 'stl', desc: 'STL for printing, GLB for 3D viewers and slides, USDZ for Apple AR' }],
    options: { size: opt(N, 'longest side: mm for STL, cm otherwise', { default: 100 }), edges: opt(B, 'tile outlines as thin rods', { default: true }) },
    returns: '{name, type, bytes, base64}', desc: 'A 3D file of what is shown, made of closed solids.', example: ['model', 'stl', { size: 80 }] },
  { name: 'video', group: 'Save', needs: 'something',
    options: { motion: opt(S, 'turn all the way round, or rock to and fro', { values: ['spin', 'rock'], default: 'spin' }),
               degrees: opt(N, 'how far it turns', { default: 360 }), seconds: opt(N, 'length', { default: 8 }), fps: opt(I, 'frames per second', { default: 30 }),
               w: opt(I, 'width, pixels', { default: 1920 }), h: opt(I, 'height, pixels', { default: 1080 }),
               labels: opt(B, 'draw the labels', { default: true }), labelPt: opt(N, 'label size, points', { default: 16 }) },
    returns: '{name, type, bytes, base64} (MP4)', desc: 'A turntable video of the current view. Slow without a GPU (as in headless Chrome): about 40 s per second of 1080p video, a quarter of that at 960 × 540; a GPU is much faster. Progress is printed while it records.', example: ['video', { seconds: 6, w: 1280, h: 720 }] },
  { name: 'growthVideo', group: 'Save', needs: 'crystal',
    options: { w: opt(I, 'width, pixels', { default: 1920 }), h: opt(I, 'height, pixels', { default: 1080 }),
               seconds: opt(N, 'length', { default: 12 }), fps: opt(I, 'frames per second', { default: 30 }),
               by: opt(S, "grow until the crystal holds endCells unit cells ('cells', drawn as cells or cages throughout) or reaches endSize ('size': cages, then cells, then the faceted crystal)", { values: ['cells', 'size'], default: 'size' }),
               endCells: opt(I, "with by 'cells': unit cells in the final crystal (1 to 10,000,000; only the visible surface is drawn)", { default: 2000 }),
               draw: opt(S, "with by 'cells': each cell as a block, or the tiling's cages inside the crystal", { values: ['blocks', 'cages'], default: 'blocks' }),
               startCells: opt(N, 'nucleus size, unit cells', { default: 1 }), endSize: opt(N, "with by 'size': final size, Å", { default: 1e5 }),
               orbit: opt(N, 'degrees the camera turns over the video', { default: 0 }), bob: opt(N, 'degrees of up-and-down sweep', { default: 0 }),
               rates: opt('object', "rate per face family over the growth, relative to the model: [start, end] or one value, e.g. {'{111}': [1, 0.3], '{100}': 2}; families left out keep the Faces rates"),
               rateChange: opt(S, "how the rates go from start to end: 'gradual' (the same change for every tenfold growth) or 'sudden' (at changeAt)", { values: ['gradual', 'sudden'], default: 'gradual' }),
               changeAt: opt(N, "with rateChange 'sudden': the size (Å) at which the rates change"), changeRates: opt('object', "older form: new rates from changeAt on, e.g. {'{111}': 2}"),
               cagesUpTo: opt(N, 'cages shown up to this many cells across', { default: 2.5 }), cellsUpTo: opt(N, 'cell blocks up to this many cells across', { default: 40 }),
               fade: opt(N, 'cross-fade width, decades of size', { default: 0.25 }), view: opt('vec3', 'viewing direction at the start'),
               fill: opt(N, 'fraction of the frame height the crystal fills', { default: 0.62 }), colors: opt('array', 'colour per face family'),
               cellColor: opt(S, "colour of unit-cell blocks '#hex' (with blockColor 'one')"),
               blockShape: opt(S, "each unit cell drawn as its Wigner-Seitz cell ('cell': space-filling, with the lattice's symmetry, e.g. a hexagonal prism) or its parallelepiped ('box')", { values: ['cell', 'box'], default: 'cell' }),
               blockColor: opt(S, "blocks in the colour of the face family they lie under ('face', as the faceted crystal) or all in cellColor ('one')", { values: ['face', 'one'], default: 'face' }) },
    returns: '{name, type, bytes, base64} (MP4)', desc: 'The crystal growing from a nucleus, through cages and cells, to its shape (Crystal mode). Each face family grows at its rate, which may change over the growth (rates). Slow: minutes.',
    example: ['growthVideo', { seconds: 8, w: 1280, h: 720 }] },
  { name: 'methods', group: 'Save', sync: true,
    options: { all: opt(B, 'one paragraph for each part open (structure and pores, tiling and windows, crystal and surface), each as it is set up, not only the view on screen', { default: false }) },
    returns: 'text', desc: 'A methods paragraph describing how the current view was made, for a paper or SI; with all, the whole set.', example: ['methods', { all: true }] },
  { name: 'project.save', group: 'Save',
    returns: '{name, type, bytes, base64}', desc: 'A project file: structure, edits, tiling, look, labels and view, to reopen with project.open().', example: ['project.save'] },
  { name: 'project.data', group: 'Save', sync: true, returns: 'the project as an object', desc: 'The project file contents without writing a file.' },
];

export const API_BY_NAME = Object.fromEntries(API_SPEC.map(e => [e.name, e]));

// ---------------------------------------------------------------- checking arguments
const typeOk = (t, x) => t.split('|').some(t1 => {
  switch (t1) {
    case 'string': return typeof x === 'string';
    case 'number': return typeof x === 'number' && isFinite(x);
    case 'integer': return Number.isInteger(x);
    case 'boolean': return typeof x === 'boolean';
    case 'array': return Array.isArray(x);
    case 'object': return x && typeof x === 'object' && !Array.isArray(x);
    case 'vec3': return Array.isArray(x) && x.length === 3 && x.every(n => typeof n === 'number' && isFinite(n));
    default: return true;
  }
});
const show = x => JSON.stringify(x);

// Throws an Error that says what is wrong and what is allowed; returns nothing when all is well.
export function checkCall(name, args) {
  const e = API_BY_NAME[name];
  if (!e) return;
  const pos = e.args || [];
  const hasOpts = !!e.options;
  const max = pos.length + (hasOpts ? 1 : 0);
  if (args.length > max) throw new Error(`${name}() takes ${max ? 'at most ' + max : 'no'} argument${max === 1 ? '' : 's'}; got ${args.length}. ${usage(e)}`);
  pos.forEach((a, k) => {
    const x = args[k];
    if (x === undefined) { if (!a.optional && a.default === undefined) throw new Error(`${name}() needs ${a.name}: ${a.desc}. ${usage(e)}`); return; }
    if (hasOpts && k === args.length - 1 && k >= pos.length) return;
    if (!typeOk(a.type, x)) throw new Error(`${name}(): ${a.name} should be ${a.type}, got ${show(x)}. ${usage(e)}`);
    if (a.values && !a.values.includes(x)) throw new Error(`${name}(): ${a.name} ${show(x)} is not one of ${a.values.map(show).join(', ')}.`);
  });
  const o = args[pos.length];
  if (!hasOpts || o == null) return;
  if (typeof o !== 'object' || Array.isArray(o)) throw new Error(`${name}(): the options should be an object like ${show(Object.fromEntries(Object.keys(e.options).slice(0, 2).map(k => [k, e.options[k].default ?? '…'])))}, got ${show(o)}.`);
  for (const [k, x] of Object.entries(o)) {
    const s = e.options[k];
    if (!s) {
      const lk = k.toLowerCase();
      const near = Object.keys(e.options).filter(c => { const lc = c.toLowerCase(); return lc.startsWith(lk.slice(0, 3)) || lc.includes(lk) || lk.includes(lc); });
      throw new Error(`${name}(): unknown option "${k}"${near.length ? ` (did you mean ${near.map(n => `"${n}"`).join(' or ')}?)` : ''}. Options: ${Object.keys(e.options).join(', ')}.`);
    }
    if (x === null) continue;
    if (!typeOk(s.type, x)) throw new Error(`${name}(): option ${k} should be ${s.type}, got ${show(x)}.`);
    if (s.values && typeof x === 'string' && !s.type.includes('vec3') && !s.values.includes(x)) throw new Error(`${name}(): option ${k} ${show(x)} is not one of ${s.values.map(show).join(', ')}.`);
    if (s.values && typeof x === 'string' && s.type.includes('vec3') && !s.values.includes(x)) throw new Error(`${name}(): option ${k} ${show(x)} should be ${s.values.map(show).join(', ')} or [u, v, w].`);
    if (typeof x === 'number' && ((s.min != null && x < s.min) || (s.max != null && x > s.max))) throw new Error(`${name}(): option ${k} ${x} is outside ${s.min}–${s.max}.`);
  }
}

// ---------------------------------------------------------------- help text
export function usage(e) {
  const a = (e.args || []).map(x => (x.optional || x.default !== undefined ? `[${x.name}]` : x.name));
  if (e.options) a.push('{options}');
  return `Usage: ${e.name}(${a.join(', ')}); help('${e.name}') for details.`;
}
export function helpText(name) {
  if (name) {
    const e = API_BY_NAME[name];
    if (!e) throw new Error(`no call "${name}". Calls: ${API_SPEC.map(x => x.name).join(', ')}`);
    const L = [`${e.name}(${[...(e.args || []).map(x => x.name), ...(e.options ? ['{options}'] : [])].join(', ')})${e.sync ? '' : '   (async)'}`, '', e.desc];
    if (e.needs) L.push('', `Needs: ${e.needs.replace('|', ' or ')} open${e.needs === 'something' ? ' (a structure, tiling or crystal)' : ''}.`);
    if (e.args?.length) { L.push('', 'Arguments:'); for (const x of e.args) L.push(`  ${x.name} (${x.type}${x.values ? ': ' + x.values.map(show).join(' | ') : ''}${x.default !== undefined ? `, default ${show(x.default)}` : ''}): ${x.desc}`); }
    if (e.options) { L.push('', 'Options:'); for (const [k, s] of Object.entries(e.options)) L.push(`  ${k} (${s.type}${s.values ? ': ' + s.values.map(show).join(' | ') : ''}${s.default !== undefined ? `, default ${show(s.default)}` : ''}): ${s.desc}`); }
    L.push('', `Returns: ${e.returns || 'nothing'}`);
    if (e.example) L.push('', `Example step: ${show(e.example)}`);
    return L.join('\n');
  }
  const groups = [...new Set(API_SPEC.map(e => e.group))];
  const L = ['mof-tiler API: window.mofTilerAPI.<call>(...). Every call returns plain data; files come back as base64.',
    "help('call') describes one call. Agents: AGENTS.md. Reference: docs/API.md.", ''];
  for (const g of groups) {
    L.push(g + ':');
    for (const e of API_SPEC.filter(x => x.group === g)) {
      const sig = `${e.name}(${[...(e.args || []).map(x => x.name), ...(e.options ? ['{…}'] : [])].join(', ')})`;
      L.push(`  ${sig.padEnd(34)} ${e.desc.split('. ')[0].replace(/\.$/, '')}`);
    }
    L.push('');
  }
  return L.join('\n');
}
