// Tiles mode: the apertures (windows) between neighbouring cages, found from the tiling and the
// structure it was made from (apertures.js), drawn as disks in the shared faces and, with necks,
// as rods from each cage's pore through its windows.
import { findApertures } from '../apertures.js';
import { APERTURE_COLORS } from '../look.js';
import { $, S, idle, nextFrame, sym, toast, v, withBusy } from './core.js';
import { currentPores, ensurePores, poreColors } from './atoms.js';

import { framesMatch } from './tiles.js';
import { setMode } from './modes.js';

// a ring whose nodes lie further than this (A) off its plane is flagged: Ø is measured flat
const PUCKERED = 1.0;

let apData = null;          // {key, windows, kinds, windowAt, tilePore}
let hiddenKinds = new Set(); // window kinds not drawn (indices into kinds)
const apKey = () => (v.data && S.st ? `${v.data.signature}:${v.data.tiles.length}:${S.st.name}:${S.st.atoms.length}:${S.st.history.length}` : '');
const apertureReady = () => !!(v.data && S.st && framesMatch());

function compute() {
  if (apData?.key === apKey()) return apData;
  const st = { cell: S.st.cell, atoms: S.st.atoms };
  const r = findApertures(v.data, st);
  if (apData?.key !== apKey()) hiddenKinds = new Set();
  apData = { key: apKey(), ...r, tilePore: null };
  return apData;
}
// each tile's pore: the largest found pore whose centre lies within the tile, as an offset from
// the tile's centre (the necks start there); none -> null, and that cage gets no necks
function tilePores() {
  const P = currentPores(); if (!P || !apData) return null;
  const M = S.st.cell, cart = f => [0, 1, 2].map(i => M[i][0] * f[0] + M[i][1] * f[1] + M[i][2] * f[2]);
  return v.data.tiles.map(t => {
    let size = 0; for (const f of t.faces) for (const p of f) size = Math.max(size, Math.hypot(p[0] - t.center[0], p[1] - t.center[1], p[2] - t.center[2]));
    let best = null;
    for (const p of P.pores) {
      const x = cart(p.frac);
      // nearest image of the pore centre to the tile centre
      const d0 = [x[0] - t.center[0], x[1] - t.center[1], x[2] - t.center[2]];
      const A = v.data.cell; let bestD = null;
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
        const d = [0, 1, 2].map(c => d0[c] + i * A[0][c] + j * A[1][c] + k * A[2][c]);
        if (!bestD || Math.hypot(...d) < Math.hypot(...bestD)) bestD = d;
      }
      const dist = Math.hypot(...bestD);
      if (dist < 0.6 * size && (!best || p.r > best.r + 0.05 || (Math.abs(p.r - best.r) <= 0.05 && dist < best.dist))) best = { offset: bestD, r: p.r, dist };
    }
    return best;
  });
}
// which kinds of cage get no necks: no pore was found inside them
function neckNote() {
  const tp = $('apNecks').checked ? apData?.tilePore : null;
  const none = tp ? [...new Set(v.data.tiles.map((t, i) => tp[i] ? null : t.type).filter(x => x != null))] : [];
  $('apNeckNote').textContent = none.length ? `No necks for ${none.map(i => sym(v.data.types[i]?.symbol ?? `tile ${i}`)).join(', ')}: no pore was found inside ${none.length > 1 ? 'these cages' : 'this cage'}.` : '';
}
const apStyle = () => document.querySelector('input[name=apStyle]:checked')?.value || 'pipe';
export const apColors = () => APERTURE_COLORS.map((c, i) => S.apColors?.[i] || c);
// which tile type each pore kind sits in (nearest tile centre, periodic), when the tiling was
// found from this structure: [symbol | null] by kind index
export function poreCages() {
  const P = currentPores(); if (!P || !apertureReady()) return null;
  const M = S.st.cell, A = v.data.cell, cart = f => [0, 1, 2].map(i => M[i][0] * f[0] + M[i][1] * f[1] + M[i][2] * f[2]);
  const near = x => {
    let best = null;
    for (const t of v.data.tiles) {
      const d0 = [0, 1, 2].map(c => x[c] - t.center[c]);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        const d = Math.hypot(...[0, 1, 2].map(c => d0[c] + i * A[0][c] + j * A[1][c] + k * A[2][c]));
        if (!best || d < best.d) best = { d, type: t.type };
      }
    }
    return best;
  };
  return P.kinds.map(K => {
    const p = P.pores.find(q => Math.abs(2 * q.r - K.d) < 0.4); if (!p) return null;
    const b = near(cart(p.frac)); return b ? v.data.types[b.type]?.symbol ?? null : null;
  });
}
function apertureOpts() {
  if (!$('apShow').checked || !apData || apData.key !== apKey()) return null;
  return { windowAt: apData.windowAt, kinds: apData.kinds, colors: apColors(), opacity: +$('apOp').value, necks: $('apNecks').checked, style: apStyle(), rings: $('apRings').checked,
    hidden: [...hiddenKinds], outer: $('apOuter').checked, neckColor: $('apNeckColor').value === 'one' ? $('apNeckOne').value : $('apNeckColor').value, tilePore: $('apNecks').checked ? apData.tilePore : null,
    // the pores drawn with the necks keep the Pores colours and visibility
    poreKinds: currentPores()?.kinds || [], poreColors: poreColors(), poreHidden: [...S.poreHidden], poreOpacity: +$('poOp').value, poreSize: +$('poSize').value };
}
// what is shown now (legend, methods), or null
export function shownApertures() { const o = apertureOpts(); return o && S.mode === 'tiles' ? o : null; }
// a window kind in words: "6-ring, 3.3 Å (free span 4.0 × 3.9 Å, 14 Å²)"
export const kindText = k => `${k.ring}-ring window Ø ${k.d.toFixed(1)} Å · ${k.long.toFixed(1)} × ${k.short.toFixed(1)} Å`;
function listKinds() {
  const box = $('apKinds');
  if (!apData || apData.key !== apKey()) { box.innerHTML = ''; return; }
  const ac = apColors();
  box.innerHTML = apData.kinds.map((k, i) => `<label class="check" style="gap:8px"><input type="checkbox" data-kind="${i}" ${hiddenKinds.has(i) ? '' : 'checked'}>` +
    `<input type="color" data-ac="${i}" value="${ac[i % ac.length]}" style="width:22px;height:18px;padding:0;border:0">` +
    `${k.ring}-ring Ø ${k.d.toFixed(1)} Å <span class="hint">${k.long.toFixed(1)} × ${k.short.toFixed(1)} Å · ${k.area.toFixed(0)} Å² · ${k.between[0] === k.between[1] ? `two ${sym(k.between[0])}` : `${sym(k.between[0])} | ${sym(k.between[1])}`} · × ${k.count} per cell` +
    `<br>node to node: ${k.edgeSpan.toFixed(1)} Å along the ring, ${k.acrossShort < k.acrossSpan - 0.3 ? `${k.acrossShort.toFixed(1)}–` : ''}${k.acrossSpan.toFixed(1)} Å across${k.planes.length ? ` · in ${k.planes.slice(0, 2).join(', ')}` : ' · not in a low-index plane'}${k.pucker > PUCKERED ? `<br><span class="warn" title="The opening is measured flat in the ring's mean plane; with the nodes this far off it, the true narrowest point through the window may differ.">⚠ puckered ring: nodes up to ${k.pucker.toFixed(1)} Å off its plane, so Ø is approximate</span>` : ''}</span></label>`).join('');
  box.querySelectorAll('input[data-kind]').forEach(el => (el.onchange = () => {
    const i = +el.dataset.kind; if (el.checked) hiddenKinds.delete(i); else hiddenKinds.add(i); redraw();
  }));
  box.querySelectorAll('input[data-ac]').forEach(el => (el.oninput = () => { S.apColors = apColors(); S.apColors[+el.dataset.ac] = el.value; redraw(); }));
}
async function redraw() {
  if (!v.data) return;
  v.apertures = apertureOpts();
  v.build(false); await idle();
}
export function apertureAvailability() {
  const ok = apertureReady();
  $('apShow').disabled = !ok;
  if (!ok && $('apShow').checked) $('apShow').checked = false;
  v.apertures = apertureOpts();
  $('apHint').textContent = ok ? '' : 'Needs the tiling found from the open structure (Tiles → Find the natural tiling).';
  $('apHint').hidden = ok;
  listKinds();
}
async function update() {
  if ($('apShow').checked) {
    await withBusy('Measuring the windows', async () => { await nextFrame(); compute(); });
    if ($('apNecks').checked && !apData.tilePore) {
      if (!currentPores()) await ensurePores();
      apData.tilePore = tilePores();
    }
  }
  neckNote();
  listKinds();
  await redraw();
}
// the necks draw the pores: follow changes to their colours and visibility
S.onPoresChanged = () => { v.apertures = apertureOpts(); };
// the Pores list names each pore's cage (atoms.js cannot import this module: it imports atoms.js)
S.poreCages = () => poreCages();
// pipes run across the gaps between the tiles: at nearly full size there is hardly a gap,
// so turning them on (in the app) makes the tiles a little smaller
// the words under Pipes / Free area, and the controls only pipes have
function styleUI() {
  const pipe = apStyle() !== 'opening';
  $('apStyleHint').textContent = pipe
    ? 'Each window is a pipe as wide as its Ø, centred at its narrowest point, across the gap between the two cages (a disc where they touch). Smaller tiles (Style → Tile scale), longer pipes.'
    : 'Free area: the region of the shared face clear of the atoms, flat in the face; its shape, not just its size. Seen best through see-through tiles (Style → Opacity about 0.3).';
  document.querySelectorAll('.ch-only').forEach(e => (e.hidden = !pipe));
}
function roomForChannels() {
  if (!$('apShow').checked || apStyle() === 'opening' || v.opts.shrink <= 0.8) return;
  v.opts.shrink = 0.75; $('shrink').value = 0.75; $('shrink').dispatchEvent(new Event('input'));
  toast('Tiles made smaller (scale 0.75) so the pipes between them show: Style → Tile scale', 5000);
}
$('apShow').onchange = () => { roomForChannels(); update(); };
$('apNecks').onchange = () => update();
$('apOp').oninput = () => redraw();
$('apRings').onchange = () => redraw();
document.querySelectorAll('input[name=apStyle]').forEach(r => (r.onchange = () => { styleUI(); roomForChannels(); redraw(); }));
styleUI();
$('apOuter').onchange = () => redraw();
$('apNeckColor').onchange = () => redraw();
$('apNeckOne').oninput = () => { $('apNeckColor').value = 'one'; redraw(); };

// the settings a project file keeps
export const apertureSettings = () => ({ show: $('apShow').checked, style: apStyle(), rings: $('apRings').checked, necks: $('apNecks').checked, outer: $('apOuter').checked, opacity: +$('apOp').value,
  colors: S.apColors || undefined, hidden: [...hiddenKinds], neckColor: $('apNeckColor').value === 'one' ? $('apNeckOne').value : $('apNeckColor').value });
export const apiApertures = async (o = {}) => {
  if (!apertureReady()) throw new Error('needs the tiling found from the open structure: tile() first (with the structure open)');
  if (S.mode !== 'tiles') { setMode('tiles'); await idle(); }
  if (o.show != null) $('apShow').checked = !!o.show;
  if (o.necks != null) $('apNecks').checked = !!o.necks;
  if (o.rings != null) $('apRings').checked = !!o.rings;
  // 'channel' is the old name of 'pipe' (projects saved before)
  if (o.style) { document.querySelector(`input[name=apStyle][value=${o.style === 'channel' ? 'pipe' : o.style}]`).checked = true; styleUI(); }
  if (o.outer != null) $('apOuter').checked = !!o.outer;
  if (o.neckColor) { if (o.neckColor.startsWith('#')) { $('apNeckColor').value = 'one'; $('apNeckOne').value = o.neckColor; } else $('apNeckColor').value = o.neckColor; }
  if (o.opacity != null) $('apOp').value = o.opacity;
  if (o.colors) S.apColors = APERTURE_COLORS.map((c, i) => o.colors[i] || S.apColors?.[i] || c);
  if (o.hidden) {
    compute();
    // kinds by index or by ring size ("4-ring")
    hiddenKinds = new Set(o.hidden.flatMap(h => typeof h === 'number' ? [h] : apData.kinds.map((k, i) => (`${k.ring}-ring` === String(h) ? i : -1)).filter(i => i >= 0)));
  }
  if (!$('apShow').checked) await withBusy('Measuring the windows', async () => { await nextFrame(); compute(); });
  await update();
  if (S.mode === 'tiles') v.fitTight();
  await idle();
  return apData.kinds.map((k, i) => ({ i, ring: k.ring, between: k.between, diameter: +k.d.toFixed(2), range: [+k.dMin.toFixed(2), +k.dMax.toFixed(2)],
    long: +k.long.toFixed(2), short: +k.short.toFixed(2), area: +k.area.toFixed(1), perCell: k.count,
    nodeSpan: { along: +k.edgeSpan.toFixed(2), across: +k.acrossSpan.toFixed(2), acrossMin: +k.acrossShort.toFixed(2) }, pucker: +k.pucker.toFixed(2), puckered: k.pucker > PUCKERED, planes: k.planes, color: apColors()[i % APERTURE_COLORS.length], shown: $('apShow').checked && !hiddenKinds.has(i) }));
};
