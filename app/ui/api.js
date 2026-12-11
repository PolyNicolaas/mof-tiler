// window.mofTilerAPI: every picture step as a call for agents and scripts (reference: docs/API.md).
import { LOOK, setLook } from '../look.js';
import { apiPores, atomOpts, draw, loadCifText, suggestedCleanup } from './atoms.js';
import { $, S, fileOut, idle, nextFrame, v } from './core.js';
import { apiApertures, poreCages } from './apertures.js';
import { apiCages, drawCrystal, drawSurface, growthVideoFile, openSurface, setCrystalModel } from './crystal.js';
import { LBL_IDS, labelOpts, modelFile, saveLabels, viewFile } from './labels.js';
import { syncLookUI } from './lookPanel.js';
import { methodsText } from './methods.js';
import { setMode } from './modes.js';
import { apiProject } from './project.js';
import { computeTiling, drawNets, showScene, posterLook, syncTiling } from './tiles.js';
import { apiSection, apiSee, apiVideo } from './viewTools.js';
import { apiShapes, fitCrystal } from './shapes.js';
import { API_BY_NAME, API_SPEC, checkCall, helpText } from './apiSpec.js';

// ------------------------------------------------------------ one API for agents and scripts
// Everything a person can do for a picture, as calls that return plain data. Every call is
// described in apiSpec.js; calls are checked against it (unknown options, wrong values, nothing
// open yet) and fail with a message that says what to do. Files come back
// as base64 (no download dialogs). window.mofTilerAPI.help() lists the calls; the reference is
// docs/API.md. Older objects (mofTiler, mofTilerCrystal, mofTilerSurface, mofTilerGrowth,
// mofTilerUI) still work.
function setChecked(id, on) { $(id).checked = !!on; $(id).dispatchEvent(new Event('change')); }
window.mofTilerAPI = {
  version: '0.3',
  help: name => helpText(name),
  state: () => ({
    mode: S.mode, loaded: { structure: S.st?.name || null, tiling: v.data?.name || null, signature: v.data?.signature || null, net: (v.data?.net || '').split(':').pop().trim() || null, crystal: S.cry?.name || null },
    structure: S.st ? { atoms: S.st.atoms.length, formula: formulaOf(S.st.atoms), ...cifCheck(), unresolved: unresolvedOf() } : null,
    view: { ortho: v.camera.ortho, locked: !!v.lock, heightAngstrom: +v.visibleHeight().toFixed(2), kind: S.mode === 'crystal' ? S.viewKind : S.mode },
    labels: labelOpts(),
    crystalFamilies: S.cry?.families ? S.cry.families.map(f => f.label) : null,
    busy: S.busyDepth > 0,
  }),
  async openCIF(text, name = 'structure.cif') {
    setMode('atoms');
    const err = await loadCifText(text, name);
    if (err) throw new Error(`could not read ${name}: ${err.message}`);
    await idle(); return this.state();
  },
  async openCIFUrl(url) { return this.openCIF(await (await fetch(url)).text(), url.split('/').pop()); },
  // find the natural tiling of the open structure with the local engine (tools/server.py)
  // tile() stays in the mode it was called from (tiles(), apertures() and cagesCrystal() open Tiles)
  async tile() { const was = S.mode; await computeTiling(); await idle(); if (was && was !== S.mode && was !== 'tiles') { setMode(was); await idle(); } return this.state(); },
  async openTiling(scene) { if (typeof scene === 'string') scene = await (await fetch(scene)).json(); showScene(scene); await idle(); return this.state(); },
  async mode(m) { setMode(m); await idle(); if (m === 'crystal') { for (let k = 0; k < 600 && !S.cry?.shape; k++) await new Promise(r => setTimeout(r, 100)); } return this.state(); },
  async view(o = {}) {
    if (o.ortho != null) { $('vOrtho').checked = !!o.ortho; v.setOrtho(!!o.ortho); }
    if (o.along) {
      const d = typeof o.along === 'string' ? { a: [1, 0, 0], b: [0, 1, 0], c: [0, 0, 1] }[o.along] : o.along;
      if (S.mode === 'crystal' && S.cry) { S.cry.view = [0, 1, 2].map(k => d[0] * S.cry.cell[0][k] + d[1] * S.cry.cell[1][k] + d[2] * S.cry.cell[2][k]); v.explicitView = true; drawCrystal(true); }
      else v.viewAlong(d);
    }
    if (o.tileAxis && S.mode === 'tiles') v.viewTileAxis(o.tileAxis);
    if (o.up !== undefined) {
      $('vUp').value = typeof o.up === 'string' ? o.up : '';
      // a crystal direction ('a', 'b', 'c' or [u, v, w]) in the cell of what is shown
      const d = typeof o.up === 'string' ? { a: [1, 0, 0], b: [0, 1, 0], c: [0, 0, 1] }[o.up] : o.up;
      const cell = S.mode === 'crystal' && S.cry ? S.cry.cell : S.mode === 'atoms' && S.st ? S.st.cellRows() : v.data?.cell || S.st?.cellRows();
      v.setUp(d && cell ? [0, 1, 2].map(k => d[0] * cell[0][k] + d[1] * cell[1][k] + d[2] * cell[2][k]) : null);
    }
    if (o.along || o.tileAxis) { await idle(); v.fitTight(); }
    if (o.fit) $('fit').click();
    // the centre of rotation: the middle of what is drawn, or a point (A, in the drawing's frame)
    if (o.center === true) v.centreRotation(); else if (Array.isArray(o.center)) v.rotateAbout(o.center);
    if (o.lock != null) { $('vLock').checked = !!o.lock; v.lockView(!!o.lock); }
    await idle(); return this.state().view;
  },
  async tiles(o = {}) {
    if (S.mode !== 'tiles') { setMode('tiles'); await idle(); }
    const ui = { shells: 'shells', cutFront: 'cutFront', centerType: 'centerType' };
    for (const [k, id] of Object.entries(ui)) if (o[k] != null) { if (k === 'cutFront') $(id).checked = o[k]; else $(id).value = o[k]; v.opts[k] = k === 'cutFront' ? !!o[k] : +o[k]; }
    if (o.hiddenTiles) {
      const bad = o.hiddenTiles.filter(k => !/^\d+@-?\d+,-?\d+,-?\d+$/.test(k) || +k.split('@')[0] >= v.data.tiles.length);
      if (bad.length) throw new Error(`no tile ${bad.join(', ')}: tile keys look like "3@0,1,0" (tile index @ cell shift); tiles() lists the shown ones`);
    }
    if (Array.isArray(o.atomTiles)) {
      const bad = o.atomTiles.filter(k => typeof k === 'number' ? !(k >= 0 && k < v.data.types.length) : !/^\d+@-?\d+,-?\d+,-?\d+$/.test(k));
      if (bad.length) throw new Error(`atomTiles: ${bad.join(', ')} is neither a tile type index nor a tile key ("3@0,1,0")`);
    }
    if (o.poster) posterLook();
    const rest = Object.fromEntries(Object.entries(o).filter(([k]) => !(k in ui) && k !== 'poster'));
    Object.assign(v.opts, rest); v.build(o.shells != null || o.centerType != null); syncTiling(); await idle();
    // what is shown changed (more tiles, atoms inside): frame it again, unless the view is locked
    if (['shells', 'cutFront', 'centerType', 'showAtoms', 'atomTiles', 'radius', 'hidden', 'hiddenTiles', 'typeShells'].some(k => k in o)) { v.fitTight(); await idle(); }
    // the tiles drawn, by key (for hiddenTiles and atomTiles): centre first, then by shell and distance
    const shown = v.shownTiles.slice().sort((a, b) => (a.shell ?? 0) - (b.shell ?? 0) || a.dist - b.dist)
      .map(t => ({ key: t.key, type: t.tile.type, ...(t.shell != null ? { shell: t.shell } : {}), distance: +t.dist.toFixed(2) }));
    return { types: v.data.types.map((t, i) => ({ i, symbol: t.symbol, color: v.opts.colors[i] })), shownCount: shown.length, shown: shown.slice(0, 300) };
  },
  // the suggested clean-up (or 'none'); returns the edits made and what is still unresolved
  async cleanup(how = 'suggested', o = {}) {
    if (o.keepH != null) $('cuKeepH').checked = o.keepH;
    const did = how === 'suggested' ? await suggestedCleanup() : [];
    await idle();
    return { edits: did, unresolved: unresolvedOf(), atoms: S.st?.atoms.length };
  },
  async atoms(o = {}) {
    if (o.style) document.querySelector(`input[name=style][value=${o.style}]`).checked = true;
    if (o.hydrogens != null) $('showH').checked = o.hydrogens;
    if (o.cells) ['ra', 'rb', 'rc'].forEach((id, k) => ($(id).value = o.cells[k]));
    if (o.cellEdges != null) $('showCell').checked = o.cellEdges;
    if (o.atomScale != null) $('atomScale').value = o.atomScale;
    if (o.bondRadius != null) $('bondRadius').value = o.bondRadius;
    if (o.colors) {
      // element colours: {Cu: '#hex'}; null puts an element back to its default
      for (const [el, c] of Object.entries(o.colors)) { if (c == null) delete S.elementColors[el]; else S.elementColors[el] = c; }
    }
    const present = new Set(S.st.atoms.map(a => a.el));
    if (o.sizes) {
      const bad = Object.keys(o.sizes).filter(el => !present.has(el));
      if (bad.length) throw new Error(`sizes: no element ${bad.join(', ')} in this structure; it has ${[...present].sort().join(', ')}`);
      for (const [el, f] of Object.entries(o.sizes)) {
        if (f == null || +f === 1) delete S.elementSizes[el];
        else if (!(+f >= 0.2 && +f <= 4)) throw new Error(`sizes: ${el} ${f} is outside 0.2–4 (times the usual size)`);
        else S.elementSizes[el] = +f;
      }
    }
    if (o.hiddenElements) {
      const bad = o.hiddenElements.filter(el => !present.has(el));
      if (bad.length) throw new Error(`no element ${bad.join(', ')} in this structure; it has ${[...present].sort().join(', ')}`);
      S.hiddenElements = new Set(o.hiddenElements);
    }
    if (o.bondColor !== undefined) { $('bondOne').checked = !!o.bondColor; if (o.bondColor) $('bondColor').value = o.bondColor; }
    if (S.mode === 'tiles' && v.data) { v.atomOpts = { ...(v.atomOpts || {}), ...atomOpts() }; v.build(false); } else draw('keep');
    await idle(); return this.state();
  },
  // every kind of crystal shape the face rates can give (Crystal → Shapes)
  async fitCrystal(o = {}) {
    if (S.mode !== 'crystal') await this.mode('crystal');
    const r = fitCrystal(o); await idle(); return r;
  },
  async shapes(o = {}) {
    if (S.mode !== 'crystal') await this.mode('crystal');
    const r = await apiShapes(o); await idle(); return r;
  },
  async crystal(o = {}) {
    if (S.mode !== 'crystal') await this.mode('crystal');
    if (o.model) document.querySelector(`input[name=cryModel][value=${o.model}]`).checked = true;
    if (o.contrast != null) $('cryContrast').value = o.contrast;
    if (o.model || o.contrast != null) { setCrystalModel(); $('families').dataset.key = ''; }
    if (o.oneColor != null) { $('cryOneColor').checked = !!o.oneColor; if (o.oneColor) $('cryColor').value = o.oneColor; }
    if (o.hidden) {
      const idx = o.hidden.map(lab => [lab, S.cry.families.findIndex(f => f.label === lab || f.hkl.join('') === String(lab))]);
      const bad = idx.filter(([, i]) => i < 0).map(([l]) => l);
      if (bad.length) throw new Error(`no face family ${bad.join(', ')}; this crystal has ${S.cry.families.map(f => f.label).join(', ')}`);
      S.cry.hidden = new Set(idx.map(([, i]) => i));
    }
    for (const [lab, c] of Object.entries(o.colors || {})) {
      const i = S.cry.families.findIndex(f => f.label === lab || f.hkl.join('') === lab);
      if (i < 0) throw new Error(`no face family ${lab}; this crystal has ${S.cry.families.map(f => f.label).join(', ')}`);
      S.cry.colors[i] = c; $('families').dataset.key = '';
    }
    for (const [lab, m] of Object.entries(o.rates || {})) {
      if (window.mofTilerCrystal.setRate(lab, m) < 0) throw new Error(`no face family ${lab}; this crystal has ${S.cry.families.map(f => f.label).join(', ')}`);
    }
    drawCrystal(true); await idle(); return window.mofTilerCrystal.get();
  },
  async surface(label, o = {}) {
    if (S.mode !== 'crystal') await this.mode('crystal');
    const i = S.cry.families.findIndex(f => f.label === label || f.hkl.join('') === String(label));
    if (i < 0) throw new Error(`no face family ${label}; this crystal has ${S.cry.families.map(f => f.label).join(', ')}`);
    openSurface(i); await idle();
    if (o.termination != null) { S.surf.termIndex = o.termination; $('sfTerm').value = o.termination; drawSurface(); }
    if (o.cutColor) { $('sfCut').value = o.cutColor; drawSurface(); }
    if (o.view) { S.surf.view = o.view; v.explicitView = true; drawSurface(true); }
    await idle(); return window.mofTilerSurface.info();
  },
  async net(o = {}) {
    if (!v.data?.nets) throw new Error('this tiling has no nets to draw (open a scene made from a CIF, or tile() one)');
    if (S.mode !== 'net') await this.mode('net');
    if (o.cells) ['nra', 'nrb', 'nrc'].forEach((id, k) => ($(id).value = o.cells[k]));
    if (o.vertexSize != null) $('nvr').value = o.vertexSize;
    if (o.edgeSize != null) $('ner').value = o.edgeSize;
    if (o.edgeColor) $('nec').value = o.edgeColor;
    if (o.cellEdges != null) $('nshowCell').checked = !!o.cellEdges;
    if (o.edges) document.querySelector(`input[name=nedges][value=${o.edges}]`).checked = true;
    if (o.atoms != null) { if (o.atoms && $('nshowAtoms').disabled) throw new Error('atoms need the structure this net was found from, open in Atoms'); $('nshowAtoms').checked = !!o.atoms; }
    if (o.atomOpacity != null) $('natomOp').value = o.atomOpacity;
    const n = v.data.nets, types = [...new Set([...(n.crystal.types || []), ...(n.ideal?.types || [])])].map(String);
    for (const [t, c] of Object.entries(o.vertexColors || {})) {
      if (!types.includes(String(t))) throw new Error(`no vertex type ${t}; this net's vertex types are ${types.join(', ')}`);
      S.nTypeColors[t] = c;
    }
    if (o.vertexColors) document.querySelectorAll('#ntypes input[type=color]').forEach((inp, i) => types[i] !== undefined && S.nTypeColors[types[i]] && (inp.value = S.nTypeColors[types[i]]));
    drawNets(!!o.cells); await idle();
    const { typeColor } = await import('../netView.js');
    return { net: (v.data.net || '').split(':').pop().trim() || null, sameGraph: !!n.same_graph,
      vertexTypes: types.map(t => ({ type: t, color: typeColor(n.crystal, { typeColors: S.nTypeColors }, isNaN(+t) ? t : +t) })) };
  },
  async look(o) { setLook(o); syncLookUI(); await idle(); return { ...LOOK }; },
  labels(o = {}) {
    for (const [k, id] of Object.entries(LBL_IDS)) if (o[k] != null) $(id).checked = !!o[k];
    if (o.fontPt) $('lbPt').value = o.fontPt; if (o.legendPos) $('lbPos').value = o.legendPos;
    saveLabels(); return labelOpts();
  },
  async model(fmt = 'stl', o = {}) { await idle(); return fileOut(await modelFile(fmt, o)); },
  async picture(fmt = 'png', o = {}) { await idle(); return fileOut(await viewFile(fmt, { ...o, auto: true })); },
  methods: (o = {}) => methodsText(o),
  project: apiProject, video: apiVideo, growthVideo: async (o = {}) => { if (S.mode !== 'crystal') await window.mofTilerAPI.mode('crystal'); await idle(); return fileOut(await growthVideoFile(o)); },
  see: apiSee, section: apiSection, cagesCrystal: apiCages, pores: async (o = {}) => { const r = await apiPores(o); const c = poreCages(); return c ? r.map(k => ({ ...k, cage: c[k.i] })) : r; }, apertures: apiApertures,
};

// ---------------------------------------------------------------- checks around every call
const tally = atoms => { const c = {}; for (const a of atoms) c[a.el] = (c[a.el] || 0) + 1; return c; };
function formulaOf(atoms) {
  const c = tally(atoms), order = Object.keys(c).sort((a, b) => (a === 'C' ? -2 : a === 'H' ? -1 : 0) - (b === 'C' ? -2 : b === 'H' ? -1 : 0) || a.localeCompare(b));
  return order.map(e => e + (c[e] > 1 ? c[e] : '')).join(' ');
}
// the CIF's own formula per cell (_chemical_formula_sum × Z) and whether the atoms match it; a
// mismatch is a hint (a formula may include solvent the clean-up removed, or count a disorder twice)
function cifCheck() {
  const f = S.st?.cifFormula;
  if (!f) return { cifFormula: null, matchesCif: null };
  const c = {}; for (const a of S.st.atoms) c[a.el] = (c[a.el] || 0) + 1;
  const els = new Set([...Object.keys(f), ...Object.keys(c)]);
  const order = [...els].sort((a, b) => (a === 'C' ? -2 : a === 'H' ? -1 : 0) - (b === 'C' ? -2 : b === 'H' ? -1 : 0) || a.localeCompare(b));
  return { cifFormula: order.filter(e => f[e]).map(e => e + (f[e] !== 1 ? f[e] : '')).join(' '), matchesCif: [...els].every(e => Math.abs((f[e] || 0) - (c[e] || 0)) < 0.5) };
}
function unresolvedOf() { return (S.st?.issues || []).filter(i => ['disorder', 'partial', 'clash'].includes(i.kind)).map(i => i.kind); }
const NEEDS = {
  structure: [() => !!S.st, 'no structure is open: call openCIF(path) or openCIFUrl(url) first'],
  tiling: [() => !!v.data, 'no tiling is open: call tile() after openCIF and cleanup, or openTiling(file)'],
  crystal: [() => !!(S.cry || S.st || v.data), 'nothing to grow a crystal from: open a structure (openCIF) or a tiling (openTiling) first'],
  'structure|tiling': [() => !!(S.st || v.data), 'open a structure (openCIF) or a tiling (openTiling) first'],
  something: [() => !!(S.st || v.data || S.cry), 'nothing is open: call openCIF(path), openTiling(file) or project.open(file) first'],
};
{
  const api = window.mofTilerAPI;
  const spot = name => { let o = api; const ks = name.split('.'); for (const k of ks.slice(0, -1)) o = o[k]; return [o, ks.at(-1)]; };
  for (const e of API_SPEC) {
    const [o, k] = spot(e.name), f = o[k];
    if (typeof f !== 'function') { console.warn('apiSpec: no call', e.name); continue; }
    o[k] = function (...args) {
      checkCall(e.name, args);
      const need = e.needs && NEEDS[e.needs];
      if (need && !need[0]()) throw new Error(`${e.name}(): ${need[1]}.`);
      // every failure names its call, also those thrown deeper in the app
      const named = err => { if (err instanceof Error && !err.message.startsWith(e.name + '(')) err.message = `${e.name}(): ${err.message}`; return err; };
      try {
        const r = f.apply(this, args);
        return r && typeof r.then === 'function' ? r.catch(err => { throw named(err); }) : r;
      } catch (err) { throw named(err); }
    };
  }
  // calls without an entry would be undocumented: say so where developers will see it
  const walk = (o, pre) => Object.entries(o).forEach(([k, x]) => {
    if (typeof x === 'function' && !API_BY_NAME[pre + k]) console.warn('apiSpec: call without an entry', pre + k);
    else if (x && typeof x === 'object' && !Array.isArray(x)) walk(x, pre + k + '.');
  });
  walk(api, '');
}
