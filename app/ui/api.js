// window.mofTilerAPI: every figure step as a call for agents and scripts (guide: docs/FIGURES.md).
import { TARGETS } from '../figure.js';
import { LOOK, setLook } from '../look.js';
import { apiPores, draw, loadCifText, suggestedCleanup } from './atoms.js';
import { $, S, fileOut, idle, nextFrame, v } from './core.js';
import { apiCages, drawCrystal, drawSurface, growthVideoFile, openSurface, setCrystalModel } from './crystal.js';
import { capturePanel, fig, figCount, figUI } from './figurePanel.js';
import { withDpi } from './image.js';
import { LBL_IDS, labelOpts, modelFile, saveLabels, viewFile } from './labels.js';
import { syncLookUI } from './lookPanel.js';
import { methodsText } from './methods.js';
import { setMode } from './modes.js';
import { apiProject } from './project.js';
import { computeTiling, showScene, syncTiling } from './tiles.js';
import { apiSection, apiSee, apiVideo } from './viewTools.js';

// ------------------------------------------------------------ one API for agents and scripts
// Everything a person can do for a figure, as calls that return plain data. Files come back
// as base64 (no download dialogs). window.mofTilerAPI.help() lists the calls; the guide is
// docs/FIGURES.md. Older objects (mofTiler, mofTilerCrystal, mofTilerSurface, mofTilerGrowth,
// mofTilerUI) still work.
function setChecked(id, on) { $(id).checked = !!on; $(id).dispatchEvent(new Event('change')); }
window.mofTilerAPI = {
  version: '0.3',
  help: () => `mof-tiler API (all calls async unless noted). Guide: docs/FIGURES.md
  state()                                   what is loaded and shown
  openCIF(text, name) | openCIFUrl(url)     a crystal structure (Atoms mode)
  cleanup('suggested')                      the usual clean-up of a raw CIF (each edit listed, undoable)
  tile()                                    the natural tiling of the open structure (needs tools/server.py with Julia)
  openTiling(sceneJson | url)               a tiling made by the engine (Tiles mode)
  mode('atoms'|'net'|'tiles'|'crystal')
  view({along:[u,v,w] | 'a'|'b'|'c', tileAxis:'vertex'|'face'|'antiface', ortho:bool, lock:bool, fit:true})
  tiles({shells, cutFront, centerType, shrink, bulge, edgeWidth, tileOpacity, hidden:[types], colors:[..]})
  atoms({style:'ballstick'|'stick'|'spacefill', hydrogens:bool, cells:[a,b,c], cellEdges:bool})
  crystal({model:'bfdh'|'net', rates:{'{111}':0.5,...}, oneColor:'#hex'|false})
  surface(familyLabel, {termination, view:'top'|'side'|'tilt'})
  look({finish, bg, palette, background, text, outline, ...})       (look.js LOOK keys)
  labels({legend, faces, scale, axes, fontPt, legendPos:'tr'|'tl'|'br'|'bl'})
  picture(fmt='png'|'svg'|'pdf', {w, h, dpi, vector, transparent}) -> {name, type, bytes, base64}
  model(fmt='stl'|'glb'|'usdz', {size, edges}) -> 3D file (size: mm for STL, cm otherwise)
  figure.set({target, width, columns, gap, aspect, letters, letterPt, letterPos, fontPt, captions, title, background, labels})
  figure.targets()                          (sync) journal and slide sizes
  figure.add({caption, render:'vector'|'image'}) -> panel index
  figure.list() (sync) | figure.remove(i) | figure.clear() | figure.open() | figure.close()
  figure.export(fmt='pdf'|'svg'|'png', {dpi}) -> {name, type, bytes, base64}
  figure.methods() (sync)                   methods text for every panel, for the SI
  methods(): a methods paragraph for the SI describing the current view (sync)
  project.save() -> file | project.data() (sync) | project.open(jsonText | object | url)
  video({motion:'spin'|'rock', degrees, seconds, fps, w, h, labels}) -> {name, type, bytes, base64}
  growthVideo({w, h, seconds, fps, startCells, endSize, orbit, bob, changeAt, changeRates}) -> MP4 file (Crystal)
  see(''|'deuter'|'protan'|'tritan'|'grey')  colour-vision preview of the screen (sync)
  section({on, along:'view'|[h,k,l], depth:-1..1})   cut away part of any view
  cagesCrystal({across:6, cut:false})       the predicted crystal built from the tiling's cages (Tiles)
  pores({show, opacity, compute}) -> [{diameter, perCell}]   largest empty spheres (Atoms)`,
  state: () => ({
    mode: S.mode, loaded: { structure: S.st?.name || null, tiling: v.data?.name || null, signature: v.data?.signature || null, crystal: S.cry?.name || null },
    view: { ortho: v.camera.ortho, locked: !!v.lock, heightAngstrom: +v.visibleHeight().toFixed(2), kind: S.mode === 'crystal' ? S.viewKind : S.mode },
    labels: labelOpts(), figure: { panels: fig.panels.length, size: fig.panels.length ? fig.sizeText() : null, target: fig.o.target },
    busy: S.busyDepth > 0,
  }),
  async openCIF(text, name = 'structure.cif') { setMode('atoms'); await loadCifText(text, name); await idle(); return this.state(); },
  async openCIFUrl(url) { return this.openCIF(await (await fetch(url)).text(), url.split('/').pop()); },
  // find the natural tiling of the open structure with the local engine (tools/server.py)
  async tile() { await computeTiling(); await idle(); return this.state(); },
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
    if (o.along || o.tileAxis) { await idle(); v.fitTight(); }
    if (o.fit) $('fit').click();
    if (o.lock != null) { $('vLock').checked = !!o.lock; v.lockView(!!o.lock); }
    await idle(); return this.state().view;
  },
  async tiles(o = {}) {
    const ui = { shells: 'shells', cutFront: 'cutFront', centerType: 'centerType' };
    for (const [k, id] of Object.entries(ui)) if (o[k] != null) { if (k === 'cutFront') $(id).checked = o[k]; else $(id).value = o[k]; v.opts[k] = k === 'cutFront' ? !!o[k] : +o[k]; }
    const rest = Object.fromEntries(Object.entries(o).filter(([k]) => !(k in ui)));
    Object.assign(v.opts, rest); v.build(o.shells != null || o.centerType != null); syncTiling(); await idle(); return { types: v.data.types.map((t, i) => ({ i, symbol: t.symbol, color: v.opts.colors[i] })) };
  },
  // the suggested clean-up (or 'none'); returns the edits made and what is still unresolved
  async cleanup(how = 'suggested') {
    const did = how === 'suggested' ? await suggestedCleanup() : [];
    await idle();
    return { edits: did, unresolved: (S.st?.issues || []).filter(i => ['disorder', 'partial', 'clash'].includes(i.kind)).map(i => i.kind), atoms: S.st?.atoms.length };
  },
  async atoms(o = {}) {
    if (o.style) document.querySelector(`input[name=style][value=${o.style}]`).checked = true;
    if (o.hydrogens != null) $('showH').checked = o.hydrogens;
    if (o.cells) ['ra', 'rb', 'rc'].forEach((id, k) => ($(id).value = o.cells[k]));
    if (o.cellEdges != null) $('showCell').checked = o.cellEdges;
    draw(true); await idle(); return this.state();
  },
  async crystal(o = {}) {
    if (S.mode !== 'crystal') await this.mode('crystal');
    if (o.model) { document.querySelector(`input[name=cryModel][value=${o.model}]`).checked = true; setCrystalModel(); $('families').dataset.key = ''; }
    if (o.oneColor != null) { $('cryOneColor').checked = !!o.oneColor; if (o.oneColor) $('cryColor').value = o.oneColor; }
    for (const [lab, m] of Object.entries(o.rates || {})) {
      if (window.mofTilerCrystal.setRate(lab, m) < 0) throw new Error(`no face family ${lab}; this crystal has ${S.cry.families.map(f => f.label).join(', ')}`);
    }
    drawCrystal(true); await idle(); return window.mofTilerCrystal.get();
  },
  async surface(label, o = {}) {
    const i = S.cry.families.findIndex(f => f.label === label || f.hkl.join('') === String(label));
    if (i < 0) throw new Error('no face family ' + label);
    openSurface(i); await idle();
    if (o.termination != null) { S.surf.termIndex = o.termination; $('sfTerm').value = o.termination; drawSurface(); }
    if (o.view) { S.surf.view = o.view; v.explicitView = true; drawSurface(true); }
    await idle(); return window.mofTilerSurface.info();
  },
  async look(o) { setLook(o); syncLookUI(); await idle(); return { ...LOOK }; },
  labels(o = {}) {
    for (const [k, id] of Object.entries(LBL_IDS)) if (o[k] != null) $(id).checked = !!o[k];
    if (o.fontPt) $('lbPt').value = o.fontPt; if (o.legendPos) $('lbPos').value = o.legendPos;
    saveLabels(); return labelOpts();
  },
  async model(fmt = 'stl', o = {}) { await idle(); return fileOut(await modelFile(fmt, o)); },
  async picture(fmt = 'png', o = {}) { await idle(); return fileOut(await viewFile(fmt, o)); },
  figure: {
    set(o = {}) { if (o.target) fig.setTarget(o.target); const { target, labels, ...rest } = o; Object.assign(fig.o, rest); if (labels) Object.assign(fig.o.labels, labels); figUI.refresh(); return { ...fig.o }; },
    targets: () => Object.fromEntries(Object.entries(TARGETS).map(([k, t]) => [k, t.name])),
    async add(o = {}) { await idle(); const p = await capturePanel(fig.panelAspect()); if (!p) return -1; Object.assign(p, o); fig.panels.push(p); figUI.refresh(); figCount(); return fig.panels.length - 1; },
    list: () => fig.panels.map((p, i) => ({ i, name: p.name, caption: p.caption, render: p.render, aspect: +p.aspect.toFixed(3), across: p.across })),
    remove(i) { fig.panels.splice(i, 1); figUI.refresh(); figCount(); return fig.panels.length; },
    clear() { fig.panels.length = 0; figUI.refresh(); figCount(); },
    methods: () => fig.methods(),
    open() { $('openFigure').click(); }, close() { $('figure').hidden = true; },
    async export(fmt = 'pdf', { dpi = 600 } = {}) {
      if (fmt === 'svg') return fileOut({ name: 'figure.svg', type: 'image/svg+xml', data: fig.svg() });
      if (fmt === 'pdf') return fileOut({ name: 'figure.pdf', type: 'application/pdf', data: await fig.pdf() });
      const { url } = await fig.png(dpi); return fileOut({ name: 'figure.png', type: 'image/png', data: withDpi(url, dpi) });
    },
  },
  methods: () => methodsText(),
  project: apiProject, video: apiVideo, growthVideo: async (o = {}) => { await idle(); return fileOut(await growthVideoFile(o)); },
  see: apiSee, section: apiSection, cagesCrystal: apiCages, pores: apiPores,
};
