// Labels on views (legend, face indices, scale bar, axes) and saving a view as PNG, SVG or PDF.
import { LABEL_DEFAULTS, annotationPrims, familyRuns, labelledView, symbolRuns } from '../annotate.js';
import { element } from '../elements.js';
import { LOOK } from '../look.js';
import { isMetal } from '../surface.js';
import { svgToPng, toPDF, toSVG } from '../vector.js';
import { Vector3 as THREE_V } from '../vendor/three.module.js';
import { atomOpts } from './atoms.js';
import { kindText, shownApertures } from './apertures.js';
import { methodsText } from './methods.js';
import { $, S, download, toast, v, withBusy } from './core.js';
import { imgPixels, withDpi } from './image.js';
import { redraw } from './lookPanel.js';

// ------------------------------------------------------------ labels, vector export, figures
// What the labels of the current view show, measured with the camera of the picture being
// made (project: world -> frame units; view: {rect, camera, visibleHeight}).
const ELEMENT_ORDER = el => (el === 'H' ? 5 : el === 'C' ? 1 : el === 'N' ? 2 : el === 'O' ? 3 : isMetal(el) ? 0 : 4);
function elementLegend(els) {
  const list = [...new Set(els)].sort((a, b) => ELEMENT_ORDER(a) - ELEMENT_ORDER(b) || a.localeCompare(b));
  return list.map(el => ({ color: S.elementColors[el] || element(el).color, runs: el, shape: 'circle' }));
}
function cellAxes(cell, camera) {
  // cell: rows are a, b, c (Cartesian)
  const q = camera.quaternion.clone().invert();
  return ['a', 'b', 'c'].map((label, k) => {
    const d = new THREE_V(...cell[k]).normalize().applyQuaternion(q);
    return { label, dx: d.x, dy: -d.y };
  });
}
export function labelContext(project, view) {
  const ctx = { faces: null, axes: null, len: null, legend: null };
  const perUnit = view.visibleHeight / view.rect.h;
  const cam = view.camera;
  if (S.mode === 'atoms' && S.st) {
    const showH = atomOpts().showHydrogens;
    ctx.legend = { items: elementLegend(S.st.atoms.filter(a => showH || a.el !== 'H').map(a => a.el)) };
    const po = atomOpts().pores;
    if (po) ctx.legend.items.push(...po.kinds.map((k, i) => ({ i, k })).filter(({ i }) => !po.hidden.includes(i)).map(({ i, k }) => ({ color: po.colors[i % po.colors.length], runs: `pore Ø ${k.d.toFixed(1)} Å`, shape: 'circle' })));
    ctx.len = perUnit;
    ctx.axes = cellAxes(S.st.cellRows(), cam);
  } else if (S.mode === 'tiles' && v.data) {
    const shown = new Set(v.shownTiles.map(t => t.tile.type));
    ctx.legend = { items: v.data.types.map((t, i) => ({ i, t })).filter(({ i }) => shown.has(i))
      .map(({ i, t }) => ({ color: v.opts.colors[i], runs: symbolRuns(t.symbol), shape: 'square' })) };
    // the framework drawn inside the tiles: its elements (and pores) belong in the key too
    if (v.opts.showAtoms && S.st && v.structure) {
      const showH = atomOpts().showHydrogens;
      ctx.legend.items.push(...elementLegend(S.st.atoms.filter(a => showH || a.el !== 'H').map(a => a.el)));
      const po = atomOpts().pores;
      if (po) ctx.legend.items.push(...po.kinds.map((k, i) => ({ i, k })).filter(({ i }) => !po.hidden.includes(i)).map(({ i, k }) => ({ color: po.colors[i % po.colors.length], runs: `pore Ø ${k.d.toFixed(1)} Å`, shape: 'circle' })));
    }
    const ap = shownApertures();
    // only what is drawn: the window kinds (and with necks, the pore kinds) of the shown tiles
    const drawn = v.group.children.find(c => c.userData?.apertures)?.userData;
    if (ap && ap.necks && drawn?.poreKinds && !(v.opts.showAtoms && atomOpts().pores)) {
      const pk = ap.poreKinds || [];
      ctx.legend.items.push(...drawn.poreKinds.sort((a, b) => a - b).filter(i => pk[i]).map(i => ({ color: ap.poreColors[i % ap.poreColors.length], runs: `pore Ø ${pk[i].d.toFixed(1)} Å`, shape: 'circle' })));
    }
    if (ap) ctx.legend.items.push(...ap.kinds.map((k, i) => ({ i, k })).filter(({ i }) => !ap.hidden.includes(i) && (!drawn?.windowKinds || drawn.windowKinds.includes(i)))
      .map(({ i, k }) => ({ color: ap.colors[i % ap.colors.length], runs: kindText(k), shape: 'square' })));
    if (v.data.frame === 'crystal') ctx.len = perUnit;
    ctx.axes = cellAxes(v.data.cell, cam);
  } else if (S.mode === 'net' && v.data?.nets) {
    ctx.axes = cellAxes(v.data.nets.crystal.cell, cam);
    const n = v.data.nets, ref = (n.ideal.name || '').replace(/^.*:\s*/, '');
    if (v.split) ctx.panels = [[{ t: n.same_graph ? 'From the structure' : 'From the structure (a different graph)' }], [{ t: `Reference: ${ref}${n.same_graph ? '' : ' (reported net)'}` }]];
  } else if (S.mode === 'crystal' && S.viewKind === 'surface' && S.surf?.slab) {
    ctx.legend = { items: [...elementLegend(S.surf.slab.atoms.map(a => a.el)), { color: $('sfCut').value, runs: 'broken bond', shape: 'line' }] };
    ctx.len = perUnit;
  } else if (S.mode === 'crystal' && S.cry?.shape) {
    // after a growth video: the grown crystal on screen, else the shape of the Faces panel
    const shape = S.viewKind === 'growth' && S.growthShape ? S.growthShape : S.cry.shape;
    const one = $('cryOneColor').checked;
    const colorOf = i => (one ? $('cryColor').value : S.cry.colors[i]);
    const tot = shape.areaByFamily.reduce((a, b) => a + b, 0);
    // every family on the shape, also tiny facets (shown as < 1%)
    const pct = i => { const p = 100 * shape.areaByFamily[i] / tot; return p < 0.5 ? '< 1%' : `${p.toFixed(0)}%`; };
    if (!one) ctx.legend = { items: S.cry.order.filter(i => shape.areaByFamily[i] / tot > 1e-5)
      .map(i => ({ color: colorOf(i), runs: [...familyRuns(S.cry.families[i].label), { t: `  ${pct(i)}${S.cry.hidden?.has(i) ? ' (open)' : ''}` }], shape: 'square' })) };
    ctx.axes = cellAxes(S.cry.cell, cam);
    cam.updateMatrixWorld();
    const camPos = cam.position, toward = new THREE_V(0, 0, 1).applyQuaternion(cam.quaternion);
    ctx.faces = [];
    for (const f of S.viewKind === 'growth' ? [] : shape.faces) {     // (the grown crystal sits off the origin: no face labels)
      if (S.cry.hidden?.has(f.family)) continue;     // open faces: no label (the face behind shows through)
      const c = f.polygon.reduce((a, p) => a.add(p), new THREE_V()).multiplyScalar(1 / f.polygon.length);
      const n = f.normal.clone().normalize();
      const look = cam.ortho ? toward : camPos.clone().sub(c).normalize();
      if (n.dot(look) < 0.25) continue;
      const P = f.polygon.map(project);
      let area = 0;
      for (let k = 0; k < P.length; k++) { const a = P[k], b = P[(k + 1) % P.length]; area += a[0] * b[1] - b[0] * a[1]; }
      // label at the centroid of the face as seen (not the projected 3D centre)
      let cx = 0, cy = 0;
      for (let k = 0; k < P.length; k++) { const a = P[k], b = P[(k + 1) % P.length], w = a[0] * b[1] - b[0] * a[1]; cx += (a[0] + b[0]) * w; cy += (a[1] + b[1]) * w; }
      const x = area ? cx / (3 * area) : project(c)[0], y = area ? cy / (3 * area) : project(c)[1];
      ctx.faces.push({ x, y, pts: P, area: Math.abs(area) / 2, hkl: f.hkl, color: colorOf(f.family) });
    }
  }
  return ctx;
}
export const hasContent = () => (S.mode === 'atoms' ? !!S.st : S.mode === 'net' ? !!v.data?.nets : S.mode === 'crystal' ? !!S.cry : !!v.data);
// ---- label settings (Image menu); they apply to saved pictures and show on the view
let labelsQueued = false;   // a redraw of the live labels is pending
export const LBL_IDS = { legend: 'lbLegend', faces: 'lbFaces', scale: 'lbScale', axes: 'lbAxes' };
export function labelOpts() {
  const o = { fontPt: +$('lbPt').value || 7, legendPos: $('lbPos').value, text: LOOK.text };
  for (const [k, id] of Object.entries(LBL_IDS)) o[k] = $(id).checked;
  return o;
}
export function saveLabels() { try { localStorage.setItem('mofTiler.labels', JSON.stringify(labelOpts())); } catch {} scheduleLabels(); }
(() => {
  let saved = null; try { saved = JSON.parse(localStorage.getItem('mofTiler.labels') || 'null'); } catch {}
  // label size: saved, else what the image preset chose (set just before), else the default
  const o = { ...LABEL_DEFAULTS, fontPt: +$('lbPt').value || LABEL_DEFAULTS.fontPt, ...(saved || {}) };
  for (const [k, id] of Object.entries(LBL_IDS)) $(id).checked = !!o[k];
  $('lbPt').value = o.fontPt; $('lbPos').value = o.legendPos || 'tr';
})();
[...Object.values(LBL_IDS), 'lbPt', 'lbPos'].forEach(id => ($(id).onchange = saveLabels));
S.labelsReady = true;
export const imgFormat = () => document.querySelector('input[name=imgFmt]:checked').value;
document.querySelectorAll('input[name=imgFmt]').forEach(r => (r.onchange = () => {
  const f = imgFormat();
  $('imgVecRow').hidden = f === 'png';
  $('png').textContent = `Save ${f.toUpperCase()}`;
}));
// ---- the labels drawn live over the view, at the proportions of the picture to be saved
// the tile shelf on the right covers the view's right edge: keep the legend clear of it
const shelfInset = () => { const sh = $('shelf'); return sh && !sh.hidden && S.mode === 'tiles' && sh.offsetWidth ? sh.offsetWidth + 12 : 0; };
export function scheduleLabels() { if (!labelsQueued) { labelsQueued = true; requestAnimationFrame(drawLabels); } }
function drawLabels() {
  labelsQueued = false;
  const box = $('labels'), o = labelOpts();
  const any = Object.keys(LBL_IDS).some(k => o[k]);
  if (!any || !hasContent() || $('view').style.visibility === 'hidden') { box.innerHTML = ''; return; }
  const W = $('view').clientWidth, H = $('view').clientHeight;
  if (!W || !H) return;
  const [pw] = imgPixels(), docW = pw / +$('imgDpi').value * 72;
  const rect = v.split ? { x: 0, y: 0, w: W / 2, h: H } : { x: 0, y: 0, w: W, h: H };
  const cam = v.camera; cam.updateMatrixWorld();
  const project = p => { const q = p.clone().project(cam); return [rect.x + (q.x + 1) / 2 * rect.w, rect.y + (1 - q.y) / 2 * rect.h]; };
  const ctx = { W, H, ...labelContext(project, { rect, camera: cam, visibleHeight: v.visibleHeight() }) };
  const prims = annotationPrims(ctx, { x: 0, y: 0, w: W, h: H }, { ...o, fontPt: o.fontPt * W / docW, insetTop: $('chip').hidden ? 0 : 34, insetRight: shelfInset() });
  box.innerHTML = toSVG(prims, W, H).replace(/^<\?xml[^>]*>\s*/, '');
}
v.onRender = scheduleLabels;
new ResizeObserver(scheduleLabels).observe($('view'));
// ---- saving the view: PNG (labels drawn on), SVG and PDF (vector shapes or the rendered image)
// file names say what the picture shows, so a set of panels does not overwrite itself
export function exportBase() {
  const safe = t => String(t).replace(/[{}()\s/]+/g, '').replace(/[^\w.-]/g, '_');
  if (S.mode === 'atoms') return (S.st?.source || 'structure').replace(/\.cif$/i, '') + ($('poShow').checked ? '-pores' : '') + (v.section ? '-section' : '');
  if (S.mode === 'crystal') return (S.cry?.name || 'crystal') + (S.viewKind === 'surface' && S.surf ? `-surface-${safe(S.cry.families[S.surf.fam]?.label || '')}` : '-shape');
  if (S.mode === 'net') return (v.data?.name || 'tiling') + '-net';
  const ap = shownApertures();
  return (v.data?.name || 'tiling') + (v.opts.clipShape ? '-cage-crystal' : v.shownTiles?.length === 1 ? '-cage' : '-cages')
    + (v.opts.showAtoms ? '-framework' : '') + (ap ? (ap.necks ? '-necks' : '-windows') : '') + (v.section ? '-section' : '');
}
// one picture of the view: {prims (document units), W, H (points)} plus the raster url when made
export function viewPicture(w, h, { vector, transparent }) {
  const dpi = +$('imgDpi').value, docW = w / dpi * 72, docH = h / dpi * 72;
  const oldT = LOOK.transparent;
  LOOK.transparent = transparent || oldT;
  if (S.mode === 'atoms') v.showStructure(S.st, atomOpts(), new Set(), false); else redraw();
  try {
    // a locked view keeps one scale across pictures: no fitting to the drawing, no room-making
    v.fitContent = !v.lock;
    const r = v.vectorize(w, h, (project, view) => ({ ...labelContext(project, view), content: v.split ? null : v.screenExtent(project, view.visibleHeight / view.rect.h) }), { prims: vector });
    const ctx = { W: r.W, H: r.H, ...r.extra };
    const url = vector ? null : v.renderImage(w, h);
    v.fitContent = false;
    const bg = transparent ? null : LOOK.background;
    const { prims, labels } = labelledView(ctx, { x: 0, y: 0, w: docW, h: docH }, { ...labelOpts(), background: bg, makeRoom: !v.lock }, { prims: vector ? r.prims : null, url, background: bg });
    return { prims, labels, url, W: docW, H: docH, ctx, raw: r };
  } finally { v.fitContent = false; LOOK.transparent = oldT; redraw(); }
}
// the view as a file: {name, data (Blob | string | bytes), type}
// what flat vector shapes cannot show: see-through tiles or pores, ambient occlusion, shadows
export function needsImage() {
  const seeThrough = (S.mode === 'tiles' && v.data && v.opts.tileOpacity < 1) || ((S.mode === 'atoms' || (S.mode === 'tiles' && v.opts.showAtoms)) && $('poShow').checked);
  const ap = shownApertures();
  return seeThrough || (ap && ap.opacity < 1) || LOOK.ao > 0 || LOOK.shadows > 0;
}
// auto: true (the API) chooses an embedded image when the view needs one, unless vector is given
// pictures show the crystal as drawn, not a face family picked out on screen
export async function viewFile(fmt, o = {}) {
  const hl = v.faceHighlight;
  if (hl != null) v.highlightFamily(null);
  try { return await viewFileInner(fmt, o); } finally { if (hl != null) v.highlightFamily(hl); }
}
async function viewFileInner(fmt = 'png', { w, h, dpi, vector, transparent, auto = false } = {}) {
  const [pw, ph] = imgPixels();
  w = w || pw; h = h || ph; dpi = dpi || +$('imgDpi').value;
  if (vector == null) vector = auto ? !needsImage() : $('imgVector').value === 'vector';
  transparent = transparent ?? ($('imgTransparent').checked || LOOK.transparent);
  const oldDpi = $('imgDpi').value; $('imgDpi').value = dpi;
  try {
    const name = `${exportBase()}_${w}x${h}.${fmt}`;
    const pic = viewPicture(w, h, { vector: fmt !== 'png' && vector, transparent });
    // the physical size and label size this file has: what a reader of the API needs to check
    const cm = x => +((x / dpi) * 2.54).toFixed(2);
    const info = { widthCm: cm(w), heightCm: cm(h), dpi, fontPt: labelOpts().fontPt, vector: fmt !== 'png' && vector };
    const r = await (async () => {
    const bg = transparent ? null : LOOK.background;
    if (fmt === 'png') {
      const url = pic.labels.length ? await svgToPng(toSVG(pic.prims, pic.W, pic.H), w, h) : pic.url;
      return { name, data: withDpi(url, dpi), type: 'image/png' };
    }
    if (fmt === 'svg') return { name, data: toSVG(pic.prims, pic.W, pic.H, { background: bg, title: exportBase() }), type: 'image/svg+xml' };
    return { name, data: await toPDF(pic.prims, pic.W, pic.H, { background: bg, title: exportBase() }), type: 'application/pdf' };
    })();
    return { ...r, info };
  } finally { $('imgDpi').value = oldDpi; }
}
export async function exportView(fmt = 'png') {
  if (!hasContent()) { toast('Nothing to save yet.'); return; }
  const [w, h] = imgPixels();
  // the menu stays open, so the same view can be saved in another format or size
  return withBusy(`Making the ${fmt.toUpperCase()} (${w} × ${h} px)`, async () => {
    try {
      const f = await viewFile(fmt);
      download(f.data, f.name, f.type); toast(`Saved ${f.name}`);
      return f.name;
    } catch (err) { toast('Could not save: ' + err.message, 6000); throw err; }
  });
}


// ---- the Export menu's tabs, and 3D models of the view (export3d.js)
// the Methods tab: the paragraph for this view, or for everything open
function fillMethods() { $('mtText').value = methodsText({ all: $('mtAll').checked }) || 'Open a structure or a tiling first.'; }
document.querySelectorAll('input[name=mtFor]').forEach(r => (r.onchange = fillMethods));
$('exportMenu').addEventListener('toggle', () => { if ($('exportMenu').open && $('exMethods').checked) fillMethods(); });
$('mtCopy').onclick = async () => { fillMethods(); try { await navigator.clipboard.writeText($('mtText').value); toast('Copied the methods text'); } catch { $('mtText').select(); document.execCommand('copy'); toast('Copied the methods text'); } };
$('mtSave').onclick = () => { fillMethods(); download($('mtText').value, exportBase() + '_methods.txt', 'text/plain'); };
document.querySelectorAll('input[name=exTab]').forEach(r => (r.onchange = () => {
  if (r.value === 'methods') fillMethods();
  document.querySelectorAll('.extab').forEach(t => (t.hidden = t.dataset.tab !== r.value));
}));
const MODEL_INFO = {
  stl: ['mm', 100, 'One colour, in millimetres, for 3D printing. Each tile, atom and bond is its own closed solid: for a print in one piece, set Tiles ▸ Style ▸ Shrink to 100% so tiles touch.'],
  glb: ['cm', 10, 'Colours and materials (glTF). Opens in Blender, PowerPoint (Insert ▸ 3D Models), Windows 3D Viewer and web viewers.'],
  usdz: ['cm', 10, 'Colours and materials, for Keynote, Apple Quick Look and AR on iPhone and iPad.'],
};
const modelFormat = () => document.querySelector('input[name=mdFmt]:checked').value;
function modelInfo() {
  const [unit, size, hint] = MODEL_INFO[modelFormat()];
  $('mdUnit').textContent = unit; $('mdSize').value = size; $('mdHint').textContent = hint + ' See-through overlays (selection, haloes) are left out.';
}
document.querySelectorAll('input[name=mdFmt]').forEach(r => (r.onchange = modelInfo));
modelInfo();
// the view as a 3D file: {name, data, type}; size in the format's unit (mm for STL, cm otherwise)
export async function modelFile(fmt = 'stl', { size, edges = true } = {}) {
  if (!hasContent()) throw new Error('nothing to export yet');
  const { bakeScene, toSTL, toGLB, toUSDZ } = await import('../export3d.js');
  size = size || MODEL_INFO[fmt][1];
  const parts = bakeScene(v.scene, { edges, edgeColor: LOOK.outline });
  if (!parts.length) throw new Error('this view has no solid shapes to export');
  const name = `${exportBase()}.${fmt}`;
  if (fmt === 'stl') return { name, data: toSTL(parts, size), type: 'model/stl' };
  if (fmt === 'glb') return { name, data: await toGLB(parts, size / 100), type: 'model/gltf-binary' };
  return { name, data: await toUSDZ(parts, size / 100), type: 'model/vnd.usdz+zip' };
}
$('mdSave').onclick = () => {
  const fmt = modelFormat();
  withBusy(`Making the ${fmt.toUpperCase()} model`, async () => {
    try { const f = await modelFile(fmt, { size: +$('mdSize').value, edges: $('mdEdges').checked }); download(f.data, f.name, f.type); toast(`Saved ${f.name}`); }
    catch (err) { toast('Could not export: ' + err.message, 6000); }
  });
};
