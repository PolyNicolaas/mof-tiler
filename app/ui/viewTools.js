// View tools: orthographic projection, view lock, section, colour-vision check, turntable videos.
import { annotationPrims } from '../annotate.js';
import { LOOK } from '../look.js';
import { drawPrims } from '../vector.js';
import { Quaternion as THREE_Q, Vector3 as THREE_V } from '../vendor/three.module.js';
import { $, S, busy, done, download, fileOut, idle, progress, toast, v, withBusy } from './core.js';
import { encodeMP4 } from './crystal.js';
import { exportBase, hasContent, labelContext, labelOpts } from './labels.js';
import { redraw } from './lookPanel.js';

// ------------------------------------------------------------ orthographic view and the view lock
$('vOrtho').onchange = () => v.setOrtho($('vOrtho').checked);
// Up: which cell axis points up on screen (its part across the line of sight)
$('vUp').onchange = () => window.mofTilerAPI.view({ up: $('vUp').value || null }).catch(err => toast(err.message, 6000));
$('vLock').onchange = () => { v.lockView($('vLock').checked); toast($('vLock').checked ? `Locked: this direction, ${(v.visibleHeight() / 10).toFixed(1)} nm tall` : 'View unlocked'); };
// ------------------------------------------------------------ section (cutaway) of any view
function currentCell() {
  // rows a, b, c (Cartesian) of the view's cell
  if (S.mode === 'atoms' && S.st) return S.st.cellRows();
  if (S.mode === 'tiles' && v.data) return v.data.cell;
  if (S.mode === 'net' && v.data?.nets) return v.data.nets.crystal.cell;
  if (S.mode === 'crystal' && S.cry) return S.cry.cell;
  return null;
}
function planeNormalOf(hkl, cell) {
  const [a, b, c] = cell.map(r => new THREE_V(...r));
  const V = a.dot(b.clone().cross(c));
  const as = b.clone().cross(c).divideScalar(V), bs = c.clone().cross(a).divideScalar(V), cs = a.clone().cross(b).divideScalar(V);
  return as.multiplyScalar(hkl[0]).add(bs.multiplyScalar(hkl[1])).add(cs.multiplyScalar(hkl[2])).normalize();
}
export function applySection() {
  if (!$('vSection').checked || !hasContent()) { v.section = null; S.sectionBase = null; redraw(); return; }
  if (!S.sectionBase) { v.section = null; redraw(); const s = v.bounds(); S.sectionBase = s ? { c: s.center.clone(), R: s.radius } : { c: v.controls.target.clone(), R: v.visibleHeight() / 2 }; }
  let n;
  if ($('vSecDir').value === 'hkl') {
    const hkl = $('vSecHkl').value.trim().split(/[\s,]+/).map(Number);
    const cell = currentCell();
    if (hkl.length !== 3 || hkl.some(isNaN) || hkl.every(x => x === 0) || !cell) { toast('Give three Miller indices, e.g. 1 1 0'); return; }
    n = planeNormalOf(hkl, cell);
  } else n = v.camera.position.clone().sub(v.controls.target).normalize();
  v.section = { n, p: S.sectionBase.c.clone().addScaledVector(n, +$('vSecDepth').value * S.sectionBase.R) };
  redraw();
}
$('vSection').onchange = () => { S.sectionBase = null; withBusy('Cutting', applySection); };
$('vSecDir').onchange = () => { $('vSecHklRow').hidden = $('vSecDir').value !== 'hkl'; if ($('vSection').checked) withBusy('Cutting', applySection); };
$('vSecHkl').onchange = () => $('vSection').checked && withBusy('Cutting', applySection);
$('vSecDepth').oninput = () => $('vSection').checked && applySection();
export const apiSection = async (o = {}) => {
  // o: {on, along: 'view' | [h,k,l], depth: -1..1}
  if (o.along) { $('vSecDir').value = Array.isArray(o.along) ? 'hkl' : 'view'; if (Array.isArray(o.along)) $('vSecHkl').value = o.along.join(' '); $('vSecHklRow').hidden = $('vSecDir').value !== 'hkl'; }
  if (o.depth != null) $('vSecDepth').value = o.depth;
  if (o.on != null) { $('vSection').checked = !!o.on; S.sectionBase = null; }
  applySection(); await idle(); return { on: !!v.section };
};
// ------------------------------------------------------------ colour-vision preview
// Only the screen is filtered; saved files keep their real colours.
const SEE_NAMES = { deuter: 'Seeing as deuteranopia', protan: 'Seeing as protanopia', tritan: 'Seeing as tritanopia', grey: 'Seeing in greyscale' };
function setSee(k) {
  if (k) document.body.dataset.see = k; else delete document.body.dataset.see;
  $('vSee').value = k || ''; $('seeChip').hidden = !k; $('seeChip').textContent = (SEE_NAMES[k] || '') + ' · preview only';
}
$('vSee').onchange = () => setSee($('vSee').value);
export const apiSee = k => { setSee(k); return k || 'normal'; };
// ------------------------------------------------------------ turntable videos of any view
// The camera turns about the view's own vertical axis through the orbit target: a full spin,
// or rocking back and forth. Labels (legend, scale bar, axes, face indices) move with the view.
const VIDEO_DEFAULTS = { motion: 'spin', degrees: 360, seconds: 8, fps: 30, w: 1920, h: 1080, labels: true, labelPt: 16 };
let vidStop = false;
function videoOptions() {
  const [w, h] = $('vdRes').value.split('x').map(Number);
  return { motion: document.querySelector('input[name=vdMotion]:checked').value, degrees: +$('vdDeg').value, seconds: +$('vdSec').value,
    fps: 30, w, h, labels: $('vdLabels').checked, labelPt: +$('vdPt').value };
}
function turntable(o) {
  o = { ...VIDEO_DEFAULTS, ...o };
  const c = v.camera, t = v.controls.target.clone();
  const start = { pos: c.position.clone(), up: c.up.clone() };
  const axis = new THREE_V(0, 1, 0).applyQuaternion(c.quaternion).normalize();
  const offset = c.position.clone().sub(t);
  const n = Math.max(2, Math.round(o.seconds * o.fps));
  const angleAt = k => {
    const f = k / n;
    return (o.motion === 'rock' ? (o.degrees / 2) * Math.sin(2 * Math.PI * f) : o.degrees * f) * Math.PI / 180;
  };
  const place = k => {
    const q = new THREE_Q().setFromAxisAngle(axis, angleAt(k));
    c.position.copy(t).add(offset.clone().applyQuaternion(q));
    c.up.copy(axis); c.lookAt(t); c.updateMatrixWorld();
    if (v.split) v.followCamera();
  };
  // keep the drawing in the frame the whole way round: sample the turn, then step back as needed
  {
    let m = 0;
    for (let k = 0; k < n; k += Math.max(1, Math.floor(n / 36))) {
      place(k);
      v.withOutputCamera(o.w, o.h, () => {
        c.updateProjectionMatrix(); c.updateMatrixWorld();
        const halfH = v.visibleHeight() / 2, asp = c.aspect;
        v.eachDrawnPoint((q, r) => { const p = q.clone().project(c); m = Math.max(m, Math.abs(p.x) + r / (halfH * asp), Math.abs(p.y) + r / halfH); });
      });
    }
    if (m > 0.96) offset.multiplyScalar(m / 0.96);
    place(0);
  }
  const restore = () => { c.position.copy(start.pos); c.up.copy(start.up); v.controls.update(); if (v.split) v.followCamera(); v.render(); };
  const canvas = document.createElement('canvas');
  const frame = k => {
    place(k);
    v.renderImage(o.w, o.h, canvas);
    if (o.labels) {
      const r = v.vectorize(o.w, o.h, (project, view) => labelContext(project, view), { prims: false });
      const ctx = { W: r.W, H: r.H, ...r.extra };
      const lo = labelOpts();
      drawPrims(canvas.getContext('2d'), annotationPrims(ctx, { x: 0, y: 0, w: o.w, h: o.h },
        { ...lo, fontPt: o.labelPt * o.w / 960, background: LOOK.transparent ? null : LOOK.background }));
    }
    return canvas;
  };
  return { n, o, frame, place, restore };
}
async function recordTurntable(o) {
  if (!hasContent()) throw new Error('nothing to show yet');
  const tt = turntable(o);
  vidStop = false;
  busy('Recording the turntable');
  try {
    return await encodeMP4(tt.n, tt.o.fps, tt.o.w, tt.o.h, async k => tt.frame(k), k => progress(`Recording: frame ${k + 1} of ${tt.n}`, (k + 1) / tt.n), () => vidStop);
  } finally { tt.restore(); done(); }
}
async function previewTurntable(o) {
  const tt = turntable(o);
  vidStop = false;
  try {
    for (let k = 0; k < tt.n && !vidStop; k++) {
      const t0 = performance.now();
      tt.place(k); v.render();
      await new Promise(r => setTimeout(r, Math.max(0, 1000 / tt.o.fps - (performance.now() - t0))));
    }
  } finally { tt.restore(); }
}
const vidName = o => `${exportBase()}-${o.motion === 'rock' ? 'rock' : 'turntable'}.mp4`;
$('vdPlay').onclick = () => { $('exportMenu').open = false; previewTurntable(videoOptions()); };
$('vdStop').onclick = () => (vidStop = true);
$('vdRec').onclick = async () => {
  $('exportMenu').open = false;
  const o = videoOptions();
  try { const blob = await recordTurntable(o); download(blob, vidName(o), 'video/mp4'); toast(`Saved ${vidName(o)}`); }
  catch (err) { toast('Could not record: ' + err.message, 6000); }
};
document.querySelectorAll('input[name=vdMotion]').forEach(r => (r.onchange = () => { $('vdDeg').value = r.value === 'rock' ? 40 : 360; }));
export const apiVideo = async (o = {}) => { await idle(); const blob = await recordTurntable(o); return fileOut({ name: vidName({ ...VIDEO_DEFAULTS, ...o }), type: 'video/mp4', data: blob }); };
