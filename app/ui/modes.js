// The rail of modes and steps, and the settings panel.
import { draw } from './atoms.js';
import { $, S, v } from './core.js';
import { crystalSetup, drawCrystal, fillGrowFamilies, openSurface } from './crystal.js';
import { atomsAvailability, drawNets, showTilingChip } from './tiles.js';

// ------------------------------------------------------------ rail, mode and panel
const TITLES = {
  open: ['Open', 'a CIF'], clean: ['Clean up', 'you decide every change'], size: ['Size', 'unit cells'],
  atoms: ['Atoms', 'how they are drawn'], colors: ['Colours', 'by element'], export: ['Save CIF', 'the cleaned structure'],
  faces: ['Faces', 'growth rates'], pores: ['Pores', 'largest empty spheres'], cstyle: ['Style', 'crystal'], grow: ['Grow', 'a video'], look: ['Look', 'colours, sheen, light'], surface: ['Surface', 'chemistry of a face'],
  scene: ['Tiling', 'from the engine'], types: ['Tiles', 'kinds of tile'], cluster: ['Cluster', 'what is shown'],
  style: ['Style', 'tiles, outlines and the style file'],
  nscene: ['Open', 'a scene made from a CIF'], ndraw: ['Net', 'how it is drawn'], ncompare: ['Compare', 'structure and reference'],
};
// the camera of each mode as last left, for project files (so every view reopens as it was)
export function cameraNow() {
  const c = v.camera;
  return { position: c.position.toArray(), target: v.controls.target.toArray(), up: c.up.toArray(), fov: c.fov, zoom: c.zoom, ortho: !!c.ortho };
}
export function applyCamera(cam) {
  const c = v.camera;
  if (!!cam.ortho !== !!c.ortho) { $('vOrtho').checked = !!cam.ortho; v.setOrtho(!!cam.ortho); }
  c.position.fromArray(cam.position); v.controls.target.fromArray(cam.target);
  if (cam.up) c.up.fromArray(cam.up);
  c.fov = cam.fov; c.zoom = cam.zoom || 1; c.updateProjectionMatrix(); v.controls.update();
  if (v.split) v.followCamera();
  v.render();
}
export function setMode(m) {
  if (S.mode && S.mode !== m && (S.st || v.data)) S.cams[S.mode] = cameraNow();
  S.mode = m; document.body.dataset.mode = m;
  document.querySelectorAll('.mode').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  openPanel(null);
  ['labL', 'labR', 'splitLine'].forEach(id => ($(id).hidden = true));
  if (m === 'atoms') { if (S.st) draw(true); else $('chip').hidden = true; }
  else if (m === 'net') { if (v.data?.nets) drawNets(true); }
  else if (m === 'crystal') { crystalSetup(); }
  else if (v.data) { atomsAvailability(); v.build(true); showTilingChip(); } else $('chip').hidden = true;
  updateEmpty();
  // frame what is drawn by its outline, once it is drawn (crystal shapes are found in a moment);
  // a reopened project puts back the camera each mode had instead
  const keep = S.restoreCams?.[m];
  if (keep) delete S.restoreCams[m];
  if (keep || m !== 'atoms') requestAnimationFrame(() => requestAnimationFrame(() => {
    if (S.mode !== m) return;
    if (keep) applyCamera(keep); else if (!v.lock) v.fitTight();
  }));
}
// sliders show their value next to their name (updated on use and when a panel opens)
const fmtVal = el => { const x = +el.value, st = +el.step || 1; return st >= 1 ? String(Math.round(x)) : x.toFixed(Math.min(3, Math.max(0, Math.ceil(-Math.log10(st))))); };
function readouts() {
  document.querySelectorAll('label.field > input[type=range]').forEach(el => {
    let o = el.parentElement.querySelector('output.val');
    if (!o) {
      o = document.createElement('output'); o.className = 'val';
      el.parentElement.querySelector('span')?.appendChild(o);
      el.addEventListener('input', () => (o.textContent = fmtVal(el)));
    }
    o.textContent = fmtVal(el);
  });
}
readouts();
export function openPanel(step) {
  readouts();
  S.openStep = step && S.openStep !== step ? step : null;
  document.querySelectorAll('.step').forEach(b => b.classList.toggle('open', b.dataset.step === S.openStep));
  $('panel').hidden = !S.openStep;
  document.querySelectorAll('.page').forEach(p => (p.hidden = p.dataset.page !== S.openStep));
  if (S.openStep) { $('panelTitle').textContent = TITLES[S.openStep][0]; $('panelHint').textContent = TITLES[S.openStep][1]; }
  if (S.openStep === 'grow' && typeof fillGrowFamilies === 'function') fillGrowFamilies();
  // the Surface step shows a surface: the one last opened, else the largest face's
  if (S.openStep === 'surface' && S.mode === 'crystal' && S.cry?.shape && S.st && S.viewKind !== 'surface')
    openSurface(S.surf?.fam ?? S.cry.order[0]);
  // the shape's steps show the shape again after a surface
  if (['faces', 'grow', 'cstyle'].includes(S.openStep) && S.mode === 'crystal' && S.viewKind === 'surface') drawCrystal(true);
  coverView();
}
// keep the drawing beside an open panel rather than under it
function coverView() {
  const p = $('panel'), view = $('view');
  if (!view || !v) return;
  const right = p.hidden ? 0 : p.getBoundingClientRect().right - view.getBoundingClientRect().left;
  v.setCovered(Math.max(0, right));
}
window.addEventListener('resize', () => requestAnimationFrame(coverView));
document.querySelectorAll('.mode').forEach(b => (b.onclick = () => setMode(b.dataset.mode)));
document.querySelectorAll('.step').forEach(b => (b.onclick = () => openPanel(b.dataset.step)));
$('panelClose').onclick = () => openPanel(null);
export function updateEmpty() {
  const has = S.mode === 'atoms' ? !!S.st : S.mode === 'net' ? !!v.data?.nets : S.mode === 'crystal' ? !!S.cry : !!v.data;
  $('empty').hidden = has;
  // without a tiling, Tiles and Net offer to find one for the open structure
  const needsTiling = (S.mode === 'tiles' || S.mode === 'net') && !has && S.st;
  $('empty').querySelector('b').textContent = needsTiling ? `No tiling yet for ${S.st.name}`
    : S.mode === 'net' ? 'The net comes with the natural tiling: open a CIF, then find its tiling'
    : S.mode === 'tiles' ? 'The cages come from the natural tiling: open a CIF, then find its tiling' : 'Start with a crystal structure';
  $('emptyTile').hidden = !needsTiling;
  // with a structure open, finding its tiling is the one next step (another CIF: the Open step)
  $('empty').querySelector('.row').hidden = !!needsTiling;
  document.dispatchEvent(new Event('mof:empty'));
  $('view').style.visibility = has ? 'visible' : 'hidden';
}
// a menu closes when you click or press Esc anywhere else
document.addEventListener('pointerdown', e => {
  for (const d of document.querySelectorAll('details.viewmenu[open]')) if (!d.contains(e.target)) d.open = false;
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('details.viewmenu[open]').forEach(d => (d.open = false)); });
document.querySelectorAll('details.viewmenu').forEach(d => d.addEventListener('toggle', () => {
  if (d.open) document.querySelectorAll('details.viewmenu').forEach(o => o !== d && (o.open = false));
}));
document.addEventListener('click', e => {
  if (!e.target.closest('details.viewmenu')) document.querySelectorAll('details.viewmenu').forEach(d => (d.open = false));
});
