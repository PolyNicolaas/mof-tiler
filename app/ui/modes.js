// The rail of modes and steps, and the settings panel.
import { draw } from './atoms.js';
import { $, S, v } from './core.js';
import { crystalSetup, drawCrystal, fillGrowFamilies, openSurface } from './crystal.js';
import { atomsAvailability, drawNets, showTilingChip } from './tiles.js';

// ------------------------------------------------------------ rail, mode and panel
const TITLES = {
  open: ['Open', 'a CIF'], clean: ['Clean up', 'you decide every change'], size: ['Size', 'unit cells'],
  atoms: ['Atoms', 'how they are drawn'], colors: ['Colours', 'by element'], export: ['Export', ''],
  faces: ['Faces', 'growth rates'], pores: ['Pores', 'largest empty spheres'], cstyle: ['Style', 'crystal'], grow: ['Grow', 'a video'], look: ['Look', 'colours, sheen, light'], surface: ['Surface', 'chemistry of a face'],
  scene: ['Tiling', 'from the engine'], types: ['Tiles', 'kinds of tile'], cluster: ['Cluster', 'what is shown'],
  style: ['Style', 'tiles, outlines and the style file'],
  nscene: ['Open', 'a scene made from a CIF'], ndraw: ['Net', 'how it is drawn'], ncompare: ['Compare', 'structure and reference'],
};
export function setMode(m) {
  S.mode = m; document.body.dataset.mode = m;
  document.querySelectorAll('.mode').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  openPanel(null);
  ['labL', 'labR', 'splitLine'].forEach(id => ($(id).hidden = true));
  if (m === 'atoms') { if (S.st) draw(true); else $('chip').hidden = true; }
  else if (m === 'net') { if (v.data?.nets) drawNets(true); }
  else if (m === 'crystal') { crystalSetup(); }
  else if (v.data) { atomsAvailability(); v.build(true); showTilingChip(); } else $('chip').hidden = true;
  updateEmpty();
  // frame what is drawn by its outline, once it is drawn (crystal shapes are found in a moment)
  if (m !== 'atoms') requestAnimationFrame(() => requestAnimationFrame(() => { if (S.mode === m && !v.lock) v.fitTight(); }));
}
export function openPanel(step) {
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
