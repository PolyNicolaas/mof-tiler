// The toolbar view buttons and the Image menu: output size, units and resolution.
import { setLook } from '../look.js';
import { draw } from './atoms.js';
import { $, S, toast, v } from './core.js';
import { drawCrystal } from './crystal.js';
import { exportView, imgFormat, saveLabels } from './labels.js';
import { drawNets } from './tiles.js';

// ------------------------------------------------------------ toolbar
document.querySelectorAll('[data-dir]').forEach(b => (b.onclick = () => v.viewAlong(b.dataset.dir.split(',').map(Number))));
// Tiles: along a cell axis, then framed by the drawing's outline
document.querySelectorAll('[data-tdir]').forEach(b => (b.onclick = () => { v.viewAlong(b.dataset.tdir.split(',').map(Number)); if (!v.lock) v.fitTight(); }));
document.querySelectorAll('[data-axis]').forEach(b => (b.onclick = () => v.viewTileAxis(b.dataset.axis)));
// turn about the middle of what is shown (double-click in the view: about the point clicked)
$('centreRot').onclick = () => { if (!v.centreRotation()) toast('Nothing is shown yet.'); };
// Fit frames what is drawn again, keeping the viewing direction (the direction buttons turn it)
$('fit').onclick = () => { S.mode === 'atoms' ? draw(false) : S.mode === 'net' ? drawNets(false) : S.mode === 'crystal' ? drawCrystal(false) : v.build(false); v.fitTight(); };
// ------------------------------------------------------------ image size
const PRESETS = {
  screen: () => ({ unit: 'px', w: $('view').clientWidth * 2, h: $('view').clientHeight * 2, dpi: 144, lock: true }),
  slide: () => ({ unit: 'px', w: 1920, h: 1080, dpi: 144, lock: false }),
  slide4k: () => ({ unit: 'px', w: 3840, h: 2160, dpi: 288, lock: false }),
  col1: () => ({ unit: 'cm', w: 8.5, h: null, dpi: 600, lock: true }),
  col2: () => ({ unit: 'cm', w: 17.8, h: null, dpi: 600, lock: true }),
  toc: () => ({ unit: 'cm', w: 8.25, h: 4.45, dpi: 600, lock: false }),
  poster: () => ({ unit: 'cm', w: 30, h: null, dpi: 300, lock: true }),
  square: () => ({ unit: 'px', w: 2048, h: 2048, dpi: 300, lock: false }),
};
const PER_INCH = { px: null, cm: 2.54, in: 1 };
const unit = () => document.querySelector('input[name=imgUnit]:checked').value;
const viewAspect = () => ($('view').clientWidth || 4) / ($('view').clientHeight || 3);
const toPx = (x, u = unit()) => (u === 'px' ? x : (x / PER_INCH[u]) * +$('imgDpi').value);
const fromPx = (p, u = unit()) => (u === 'px' ? p : (p / +$('imgDpi').value) * PER_INCH[u]);
const roundU = (x, u = unit()) => (u === 'px' ? Math.round(x) : Math.round(x * 100) / 100);
export function imgPixels() {
  const w = Math.max(1, Math.round(toPx(+$('imgW').value || 0)));
  const h = Math.max(1, Math.round(toPx(+$('imgH').value || 0)));
  return [w, h];
}
export function imgInfo() {
  const [w, h] = imgPixels(), dpi = +$('imgDpi').value;
  const cm = x => ((x / dpi) * 2.54).toFixed(1);
  $('imgInfo').textContent = `${w} × ${h} px · ${cm(w)} × ${cm(h)} cm at ${dpi} dpi`;
  try { localStorage.setItem('mofTiler.image', JSON.stringify({ preset: $('imgPreset').value, unit: unit(), w: $('imgW').value, h: $('imgH').value, dpi: $('imgDpi').value, lock: $('imgLock').checked, transparent: $('imgTransparent').checked })); } catch {}
}
const PRESET_PT = { screen: 12, slide: 18, slide4k: 18, col1: 7, col2: 7, toc: 8, poster: 24, square: 12 };
function applyPreset(key) {
  if (key === 'custom') return imgInfo();
  const p = PRESETS[key]();
  if (PRESET_PT[key]) { $('lbPt').value = PRESET_PT[key]; if (S.labelsReady) saveLabels(); }
  document.querySelector(`input[name=imgUnit][value=${p.unit}]`).checked = true;
  $('imgDpi').value = p.dpi; $('imgLock').checked = p.lock;
  $('imgW').value = roundU(p.w, p.unit);
  $('imgH').value = roundU(p.h ?? p.w / viewAspect(), p.unit);
  imgInfo();
}
$('imgPreset').onchange = () => applyPreset($('imgPreset').value);
const custom = () => { $('imgPreset').value = 'custom'; };
$('imgW').oninput = () => { custom(); if ($('imgLock').checked) $('imgH').value = roundU(+$('imgW').value / viewAspect()); imgInfo(); };
$('imgH').oninput = () => { custom(); if ($('imgLock').checked) $('imgW').value = roundU(+$('imgH').value * viewAspect()); imgInfo(); };
$('imgDpi').oninput = () => { custom(); imgInfo(); };
$('imgLock').onchange = () => { if ($('imgLock').checked) $('imgH').value = roundU(+$('imgW').value / viewAspect()); imgInfo(); };
$('imgTransparent').onchange = imgInfo;
let lastUnit = 'px';
document.querySelectorAll('input[name=imgUnit]').forEach(r => (r.onchange = () => {
  // same size, new units
  const w = toPx(+$('imgW').value, lastUnit), h = toPx(+$('imgH').value, lastUnit);
  lastUnit = unit(); $('imgW').value = roundU(fromPx(w)); $('imgH').value = roundU(fromPx(h)); imgInfo();
}));
$('exportMenu').addEventListener('toggle', () => { if ($('exportMenu').open && $('imgLock').checked) { $('imgH').value = roundU(+$('imgW').value / viewAspect()); imgInfo(); } });
try {
  const saved = JSON.parse(localStorage.getItem('mofTiler.image') || 'null');
  if (saved) {
    $('imgPreset').value = saved.preset; document.querySelector(`input[name=imgUnit][value=${saved.unit}]`).checked = true;
    lastUnit = saved.unit; $('imgW').value = saved.w; $('imgH').value = saved.h; $('imgDpi').value = saved.dpi;
    $('imgLock').checked = saved.lock; $('imgTransparent').checked = saved.transparent;
    imgInfo();
  } else applyPreset('screen');
} catch { applyPreset('screen'); }
// PNG files carry their resolution in a pHYs chunk, so documents place them at the right physical size
export function withDpi(dataUrl, dpi) {
  const bin = atob(dataUrl.split(',')[1]);
  const png = Uint8Array.from(bin, c => c.charCodeAt(0));
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4);   // length, "pHYs"
  dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;      // pixels per metre, x and y; unit = metre
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const at = 33;                                                 // after the signature and the IHDR chunk
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, at)); out.set(chunk, at); out.set(png.subarray(at), at + chunk.length);
  return new Blob([out], { type: 'image/png' });
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
$('png').onclick = () => exportView(imgFormat());
$('theme').onchange = () => {
  const t = $('theme').value;
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
};
