// Crystal mode: growth faces and rates, the Wulff shape, a crystal built from cages, the surface of a face, growth videos.
import { formatLength } from '../annotate.js';
import { Growth, scaleBar } from '../growth.js';
import { FACE_COLORS, LOOK } from '../look.js';
import { defaultRates, faceFamilies, wulffShape } from '../morphology.js';
import { buildSlab, buildingUnits, slabGroup, terminations } from '../surface.js';
import { Vector3 as THREE_V } from '../vendor/three.module.js';
import { $, S, busy, done, idle, nextFrame, progress, progress as showProgress, toast, v, withBusy } from './core.js';
import { openPanel, setMode, updateEmpty } from './modes.js';
import { syncTiling } from './tiles.js';

// ------------------------------------------------------------ crystal shape
// Growth-face families and the Wulff shape for per-family growth rates.

function crystalSource() {
  // the structure's atoms and bonds whenever a structure is open: its lattice is the crystal's.
  // The net of a tiling alone can repeat more finely than the crystal (MOF-5: the Zn4O centres
  // repeat every a/2, losing the F centring), which halves every d-spacing. So the net is used
  // only when no structure is open (a tiling opened by itself).
  const net = v.data?.nets?.crystal;
  if (net && !S.st) return {
    key: 'net:' + (v.data.name || ''), name: v.data.name, what: `the net of ${v.data.name} (${net.frac.length} vertices per cell)`,
    cell: net.cell, points: net.frac, types: net.types || null,
    segments: net.edges.map(([i, j, o]) => [net.frac[i], net.frac[j].map((x, k) => x + o[k])]),
  };
  if (S.st) {
    const heavy = S.st.atoms.map((a, i) => i).filter(i => S.st.atoms[i].el !== 'H');
    const cell = S.st.cellRows();
    return {
      key: 'st:' + S.st.name + ':' + S.st.atoms.length, name: S.st.name, what: `the atoms and bonds of ${S.st.name}`,
      cell, points: heavy.map(i => S.st.atoms[i].frac), types: heavy.map(i => S.st.atoms[i].el),
      segments: [...S.st.bonds.map(b => [S.st.atoms[b.i].frac, S.st.atoms[b.j].frac.map((x, k) => x + b.shift[k]), 1]), ...weakContacts(S.st)],
    };
  }
  return null;
}
// Close non-bonded contacts between heavy atoms of different molecules or layers (3.0-4.2 A),
// e.g. the pi-stacking that holds 2D COF layers together: weak links, weight 0.1 each.
function weakContacts(st) {
  // pairs joined by three or fewer bonds are molecular geometry, not contacts
  const n = st.atoms.length, adj = Array.from({ length: n }, () => []);
  for (const b of st.bonds) { adj[b.i].push([b.j, b.shift]); adj[b.j].push([b.i, b.shift.map(x => -x)]); }
  const near = i => {
    const seen = new Set([`${i},0,0,0`]); let front = [[i, [0, 0, 0]]];
    for (let d = 0; d < 3; d++) {
      const next = [];
      for (const [u, o] of front) for (const [v, sh] of adj[u]) {
        const t = [o[0] + sh[0], o[1] + sh[1], o[2] + sh[2]], k = `${v},${t[0]},${t[1]},${t[2]}`;
        if (!seen.has(k)) { seen.add(k); next.push([v, t]); }
      }
      front = next;
    }
    return seen;
  };
  const cache = new Map();
  const out = [];
  st.forPairs(4.2, (i, j, d, shift) => {
    if (d < 3.0 || st.atoms[i].el === 'H' || st.atoms[j].el === 'H') return;
    if (!cache.has(i)) cache.set(i, near(i));
    if (cache.get(i).has(`${j},${shift[0]},${shift[1]},${shift[2]}`)) return;
    out.push([st.atoms[i].frac, st.atoms[j].frac.map((x, k) => x + shift[k]), 0.1]);
  });
  return out;
}
export function crystalSetup(force = false) {
  const src = crystalSource();
  if (!src) { S.cry = null; updateEmpty(); $('crySource').textContent = 'Open a CIF (Atoms) or a tiling scene (Tiles) first.'; return; }
  const maxIndex = +$('cryMax').value;
  const key = src.key + ':' + maxIndex;
  if (S.cry && S.cry.key === key && !force) { drawCrystal(true); return; }
  withBusy('Finding growth faces', async () => {
    await nextFrame();
    const { ops, families } = faceFamilies(src.cell, { points: src.points, types: src.types, segments: src.segments, maxIndex });
    v.faceHighlight = null;                       // a picked family belonged to the previous crystal
    S.cry = { key, name: src.name, from: src.key.startsWith('net:') ? 'net' : 'structure', what: src.what, cell: src.cell, families, ops, mult: families.map(() => 1), colors: families.map((_, i) => FACE_COLORS[i % FACE_COLORS.length]) };
    setCrystalModel();
    $('crySource').textContent = `From ${src.what}. ${ops.length} symmetry operations, ${families.length} face families up to index ${maxIndex}.`;
    updateEmpty();
    drawCrystal(true);
    applyPendingCrystal();
  });
}
// a reopened project's crystal: its rates, colours, view and the surface it showed
function applyPendingCrystal() {
  const p = S.pendingCrystal; if (!p || !S.cry) return;
  S.pendingCrystal = null;
  p.crystal.labels.forEach((lab, j) => {
    const i = S.cry.families.findIndex(f => f.label === lab);
    if (i >= 0) { S.cry.mult[i] = p.crystal.mult[j]; S.cry.colors[i] = p.crystal.colors[j]; }
  });
  S.cry.view = p.crystal.view || undefined;
  $('families').dataset.key = ''; drawCrystal(true);
  if (p.surface) {
    openSurface(p.surface.fam);
    const wait = () => { if (!S.surf?.terms) return setTimeout(wait, 100); S.surf.termIndex = p.surface.termIndex; $('sfTerm').value = p.surface.termIndex; S.surf.view = p.surface.view; drawSurface(true); };
    wait();
  }
}
export function setCrystalModel() {
  const model = document.querySelector('input[name=cryModel]:checked').value;
  // rate contrast n: rates are the model's raised to the power n (the slowest stays 1). n < 1
  // moves the rates towards equal, n > 1 spreads them (Hartman & Bennema 1980: the rate rises
  // with the attachment energy, but how steeply depends on the growth mechanism)
  const n = Math.max(0, Math.min(3, +$('cryContrast').value || 0));
  S.cry.contrast = n;
  S.cry.base = defaultRates(S.cry.families, model).map(r => Math.pow(r, n));
  // list order: slowest (most important) first
  S.cry.order = S.cry.families.map((_, i) => i).sort((a, b) => S.cry.base[a] - S.cry.base[b]);
}
function crystalShape() {
  const dists = S.cry.families.map((_, i) => S.cry.base[i] * S.cry.mult[i]);
  return wulffShape(S.cry.families, S.cry.cell, dists);
}
export function drawCrystal(resetCamera = false) {
  if (!S.cry) return;
  S.viewKind = 'shape';
  S.cry.shape = crystalShape();
  const one = $('cryOneColor').checked;
  const colors = S.cry.families.map((_, i) => (S.cry.hidden?.has(i) ? null : one ? $('cryColor').value : S.cry.colors[i]));
  v.showCrystal(S.cry.shape, colors, { edgeWidth: +$('cryEdge').value, view: S.cry.view }, resetCamera);
  if (resetCamera && !v.lock) v.fitTight();
  renderFamilies();
  $('chip').hidden = false; $('chip').classList.remove('warn');
  const tot = S.cry.shape.areaByFamily.reduce((a, b) => a + b, 0);
  const main = S.cry.order.filter(i => S.cry.shape.areaByFamily[i] / tot > 0.01).slice(0, 4)
    .map(i => `${S.cry.families[i].label} ${(100 * S.cry.shape.areaByFamily[i] / tot).toFixed(0)}%`);
  $('chip').textContent = `${S.cry.name} · ${main.join(' · ')}`;
  document.dispatchEvent(new Event('mof:crystal'));
}
// a face family picked (in the view or by its name): it stands out, and its row is marked
function pickFamily(i) {
  if (!S.cry) return;
  S.cry.picked = i;
  v.highlightFamily(i);
  renderFamilies();
  if (i != null) {
    if (S.openStep !== 'faces') setStep('faces');
    const row = [...$('families').children].find(r => +r.dataset.i === i);
    row?.scrollIntoView({ block: 'nearest' });
    $('chip').textContent = `${S.cry.name} · ${S.cry.families[i].label}: ${S.cry.families[i].members.length} faces · d = ${S.cry.families[i].d.toFixed(2)} Å`;
  }
}
v.onPickFace = fam => { if (S.mode === 'crystal' && S.viewKind === 'shape') pickFamily(fam == null || S.cry?.picked === fam ? null : fam); };
function renderFamilies() {
  const box = $('families');
  const tot = S.cry.shape.areaByFamily.reduce((a, b) => a + b, 0);
  const list = S.cry.order;
  if (box.dataset.key !== S.cry.key + list.length) {
    box.innerHTML = ''; box.dataset.key = S.cry.key + list.length;
    for (const i of list) {
      const f = S.cry.families[i];
      const row = document.createElement('div'); row.className = 'fam'; row.dataset.i = i;
      row.innerHTML = `<input type="checkbox" title="fill these faces (untick: outline only)" ${S.cry.hidden?.has(i) ? '' : 'checked'}><input type="color" value="${S.cry.colors[i]}"><span class="lab" title="${f.members.length} faces; effective spacing d = ${f.d.toFixed(2)} Å${f.n > 1 ? ` (reflection ${f.hkl.map(x => f.n * x).join(' ')}: the space group thins the planes ${f.n}-fold)` : ''}">${f.label} <span class="hint">×${f.members.length}</span></span>` +
        `<input type="range" min="-1" max="1" step="0.02" value="${Math.log10(S.cry.mult[i])}" title="Relative growth rate"><span class="pct"></span>` +
        `<button class="btn mini sfbtn" title="Show the atoms at this face">⊥</button>`;
      const [fill, col, rate] = row.querySelectorAll('input');
      row.onmouseenter = () => v.highlightFamily(i);
      row.onmouseleave = () => v.highlightFamily(S.cry.picked ?? null);
      row.querySelector('.lab').onclick = () => pickFamily(S.cry.picked === i ? null : i);
      fill.onchange = () => { S.cry.hidden = S.cry.hidden || new Set(); if (fill.checked) S.cry.hidden.delete(i); else S.cry.hidden.add(i); drawCrystal(); };
      row.querySelector('.sfbtn').onclick = () => openSurface(i);
      col.oninput = () => { S.cry.colors[i] = col.value; drawCrystal(); };
      rate.oninput = () => { S.cry.mult[i] = Math.pow(10, +rate.value); drawCrystal(); };
      rate.ondblclick = () => { S.cry.mult[i] = 1; rate.value = 0; drawCrystal(); };
      box.appendChild(row);
    }
  }
  let hiddenAbsent = 0;
  for (const row of box.children) {
    const i = +row.dataset.i, a = S.cry.shape.areaByFamily[i] / tot, on = a > 0.0005;
    row.querySelector('.pct').textContent = on ? (100 * a).toFixed(a < 0.1 ? 1 : 0) + '%' : '–';
    row.classList.toggle('absent', !on);
    row.classList.toggle('picked', S.cry.picked === i);
    // families not on the crystal are listed only on request (their sliders can bring them in)
    row.hidden = !on && !$('cryAll').checked && S.cry.picked !== i;
    if (row.hidden) hiddenAbsent++;
  }
  $('cryAllN').textContent = hiddenAbsent ? `(${hiddenAbsent} more)` : '';
}
document.querySelectorAll('input[name=cryModel]').forEach(r => (r.onchange = () => { if (S.cry) { setCrystalModel(); $('families').dataset.key = ''; drawCrystal(); } }));
$('cryContrast').onchange = () => { if (S.cry) { setCrystalModel(); $('families').dataset.key = ''; drawCrystal(); } };
$('cryMax').onchange = () => crystalSetup(true);
$('cryReset').onclick = () => { if (!S.cry) return; S.cry.mult = S.cry.families.map(() => 1); $('families').dataset.key = ''; drawCrystal(); };
$('cryAll').onchange = () => { if (S.cry) { $('families').dataset.key = ''; renderFamilies(); } };
['cryEdge', 'cryColor'].forEach(id => ($(id).oninput = () => drawCrystal()));
$('cryOneColor').onchange = () => drawCrystal();
document.querySelectorAll('[data-cdir]').forEach(b => (b.onclick = () => {
  if (!S.cry) return;
  const d = b.dataset.cdir.split(',').map(Number);
  S.cry.view = [0, 1, 2].map(k => d[0] * S.cry.cell[0][k] + d[1] * S.cry.cell[1][k] + d[2] * S.cry.cell[2][k]);
  v.explicitView = true;
  drawCrystal(true);
}));
// for headless rendering and the agent
window.mofTilerCrystal = {
  setup: () => crystalSetup(true),
  // families with their spacing, relative growth rate (1 = the model's own) and share of the
  // surface (%); source: what the shape was predicted from ('structure': its atoms, or 'net')
  get: () => {
    if (!S.cry) return null;
    const a = S.cry.shape?.areaByFamily || [], tot = a.reduce((x, y) => x + y, 0) || 1;
    return { source: S.cry.from, from: S.cry.what,
      families: S.cry.families.map((f, i) => ({ label: f.label, hkl: f.hkl.map(x => x + 0), d: +f.d.toFixed(3), rate: S.cry.mult[i], surfacePercent: +(100 * (a[i] || 0) / tot).toFixed(1) }))
        .sort((x, y) => y.surfacePercent - x.surfacePercent) };
  },
  setRate: (label, mult) => { const i = S.cry.families.findIndex(f => f.label === label || f.hkl.join('') === label); if (i >= 0) { S.cry.mult[i] = mult; $('families').dataset.key = ''; drawCrystal(); } return i; },
  draw: reset => drawCrystal(reset),
};
// ------------------------------------------------------------ a crystal made of its cages
// The tiling's tiles whose centres lie inside the predicted Wulff shape, scaled to a given
// number of cages across, optionally cut open at the front.
async function cagesCrystal(across = 6, cut = false) {
  if (!S.cry?.shape) throw new Error('predict the crystal shape first (Crystal mode)');
  // the shape and the tiling must share a frame: the tiling's own net, or a tiling found from
  // the open structure (crystal frame, the structure's own cell)
  if (!v.data || (!S.cry.key.startsWith('net:') && !(v.data.frame === 'crystal' && S.st && v.data.fromStructure === S.st)))
    throw new Error('needs a tiling made from this structure (Tiles → Find the natural tiling), open in Tiles');
  const dists = S.cry.families.map((_, i) => S.cry.base[i] * S.cry.mult[i]);
  const seen = new Set(), planes = [];
  for (const f of S.cry.shape.faces) {
    const n = f.normal.clone().normalize(), k = n.toArray().map(x => x.toFixed(4)).join(',');
    if (seen.has(k)) continue; seen.add(k);
    planes.push({ n: n.toArray(), d: dists[f.family] });
  }
  const A = v.data.cell.map(r => new THREE_V(...r));
  const spacing = Math.cbrt(Math.abs(A[0].dot(A[1].clone().cross(A[2]))) / v.data.tiles.length);
  const dmin = Math.min(...planes.map(p => p.d));
  const s = (across / 2) * spacing / dmin;
  planes.forEach(p => (p.d *= s));
  const reach = Math.max(...S.cry.shape.vertices.map(x => x.length())) * s;
  let maxSize = 0;
  for (const t of v.data.tiles) { const c = new THREE_V(...t.center); for (const f of t.faces) for (const p of f) maxSize = Math.max(maxSize, c.distanceTo(new THREE_V(...p))); }
  setMode('tiles');
  await idle();
  return withBusy(`Placing the cages of a ${across}-cage crystal`, async () => {
    Object.assign(v.opts, { clipShape: planes, shells: 0, radius: reach / (2 * maxSize) + 0.6, cutFront: cut });
    $('shells').value = 0; $('cutFront').checked = cut; $('clearShape').hidden = false;
    if (S.cry.view) v.viewDir = new THREE_V(...S.cry.view).normalize();
    v.build(true); syncTiling();
    return v.shownTiles.length;
  });
}
$('cgBuild').onclick = () => cagesCrystal(+$('cgAcross').value, $('cgCut').checked).then(n => n && toast(`${n} cages`)).catch(err => toast(err.message, 6000));
$('clearShape').onclick = () => withBusy('Building the cluster', () => { v.opts.clipShape = null; v.opts.shells = 2; $('shells').value = 2; $('clearShape').hidden = true; v.build(true); syncTiling(); });
export const apiCages = async (o = {}) => {
  // predict the shape from this tiling's net first if that has not been done (as the button does)
  if (v.data && !S.cry?.shape) { await window.mofTilerAPI.mode('crystal'); await window.mofTilerAPI.mode('tiles'); }
  const n = await cagesCrystal(o.across ?? 6, !!o.cut); await idle(); return { tiles: n };
};
// ------------------------------------------------------------ surface chemistry of a face

const setStep = step => { if (S.openStep !== step) openPanel(step); };
export function openSurface(fam) {
  if (!S.st) { toast('The surface view needs the atoms: open the CIF in Atoms first.', 6000); return; }
  setStep('surface');
  fillSurfaceFamilies(fam);
  surfaceFace(fam);
}
function fillSurfaceFamilies(fam) {
  const sel = $('sfFam'); sel.innerHTML = '';
  for (const i of S.cry.order.slice(0, 12)) sel.add(new Option(S.cry.families[i].label, i));
  if (fam != null) sel.value = fam;
}
function surfaceFace(fam) {
  withBusy('Cutting the surface', async () => {
    await nextFrame();
    const key = S.st.name + ':' + S.st.atoms.length + ':' + S.st.bonds.length;
    if (!S.surf || S.surf.stKey !== key) S.surf = { stKey: key, bu: buildingUnits(S.st), view: 'tilt' };
    const f = S.cry.families[fam];
    // the structure's own cell (the atoms' frame); Miller indices are the same lattice
    S.surf.fam = fam; S.surf.h = f.hkl;
    S.surf.terms = terminations(S.st, S.surf.h, S.surf.bu);
    S.surf.termIndex = 0;
    $('sfFace').textContent = f.label;
    $('sfNote').textContent = 'Nodes and linkers are kept whole; the cut breaks metal–ligand bonds. Terminations are listed cheapest first (fewest bonds broken).';
    const ts = $('sfTerm'); ts.innerHTML = '';
    S.surf.terms.forEach((t, k) => ts.add(new Option(`${t.label} · ${(t.metalPerNm2 + t.ligandPerNm2).toFixed(1)} bonds/nm²`, k)));
    drawSurface(true);
  });
}
export function drawSurface(resetCamera = false) {
  if (!S.surf || !S.surf.terms?.length) return;
  const t = S.surf.terms[S.surf.termIndex];
  S.viewKind = 'surface';
  const depth = +$('sfDepth').value, width = +$('sfWidth').value;
  const slab = buildSlab(S.st, S.surf.h, t.z, { depth, width, showH: $('sfH').checked, bu: S.surf.bu });
  S.surf.slab = slab;
  const g = slabGroup(slab, { colors: S.elementColors, sizes: S.elementSizes, plane: $('sfPlane').checked, highlight: $('sfHalo').checked, cutColor: $('sfCut').value });
  g.position.y = depth / 2;               // centre the slab on the view target
  g.userData.ownUp = true;                // top, side and tilt set the slab's orientation; Up does not apply
  const dirs = { top: [0, 1, 0.0001], side: [0, 0.02, 1], tilt: [0.35, 0.75, 1] };
  v.showGroup(g, { dir: dirs[S.surf.view], radius: Math.hypot(width / 2, depth / 2) * 0.95, resetCamera });
  // chemistry summary
  const rows = slab.cuts.map(c => `<tr><td>${c.pair}</td><td style="text-align:right">${c.perNm2.toFixed(2)}</td></tr>`).join('');
  const ex = [...slab.exposed].map(([e, n]) => `${e} ${n}`).join(', ');
  $('sfChem').innerHTML = `<b>${t.label}</b><br>Broken bonds per nm² of surface:` +
    `<table style="width:100%;margin:4px 0">${rows}<tr><td><b>total</b></td><td style="text-align:right"><b>${slab.totalPerNm2.toFixed(2)}</b></td></tr></table>` +
    `Exposed atoms in this slab (haloed): ${ex || 'none'}.<br>Open metal sites: ${t.metalPerNm2.toFixed(2)} bonds/nm²; dangling linker ends: ${t.ligandPerNm2.toFixed(2)} bonds/nm². ` +
    `These are where solvent, modulators or capping agents bind.`;
  $('chip').hidden = false; $('chip').classList.remove('warn');
  $('chip').textContent = `${S.cry.name} · ${S.cry.families[S.surf.fam].label} surface · ${t.label}`;
}
$('sfFam').onchange = () => surfaceFace(+$('sfFam').value);
$('sfTerm').onchange = () => { if (!S.surf) return; S.surf.termIndex = +$('sfTerm').value; drawSurface(); };
['sfDepth', 'sfWidth'].forEach(id => ($(id).onchange = () => withBusy('Cutting the surface', async () => { await nextFrame(); drawSurface(true); })));
['sfPlane', 'sfHalo', 'sfH'].forEach(id => ($(id).onchange = () => drawSurface()));
$('sfCut').oninput = () => drawSurface();
$('sfTop').onclick = () => { if (!S.surf) return; S.surf.view = 'top'; v.explicitView = true; drawSurface(true); };
$('sfSide').onclick = () => { if (!S.surf) return; S.surf.view = 'side'; v.explicitView = true; drawSurface(true); };
$('sfTilt').onclick = () => { if (!S.surf) return; S.surf.view = 'tilt'; v.explicitView = true; drawSurface(true); };
$('sfBack').onclick = () => { setStep('faces'); drawCrystal(true); };
window.mofTilerSurface = { open: fam => openSurface(fam), term: k => { S.surf.termIndex = k; $('sfTerm').value = k; drawSurface(); }, view: w => { S.surf.view = w; drawSurface(true); }, info: () => S.surf && { terms: S.surf.terms, cuts: S.surf.slab?.cuts, exposed: S.surf.slab && [...S.surf.slab.exposed] } };
// ------------------------------------------------------------ growth video
// One frame of the growth: the 3D view plus a scale bar and the crystal size.

function makeGrowth(options = {}) {
  if (!S.cry) throw new Error('open the Crystal mode first');
  const one = $('cryOneColor').checked;
  S.growth = new Growth(v, S.cry, { colors: S.cry.families.map((_, i) => (one ? $('cryColor').value : S.cry.colors[i])), ...options });
  return S.growth;
}
async function growthFrameImage(k, width, height, canvas = null) {
  const info = S.growth.renderFrame(k);
  const img = new Image();
  img.src = v.renderImage(width, height);
  await img.decode();
  const c = canvas || document.createElement('canvas');
  c.width = width; c.height = height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const u = height / 1080;
  const bar = scaleBar(info.visibleHeight, height, width);
  g.fillStyle = LOOK.text; g.strokeStyle = LOOK.text;
  g.fillRect(60 * u, height - 90 * u, bar.px, 10 * u);
  g.font = `${30 * u}px "IBM Plex Sans", Helvetica, Arial, sans-serif`;
  g.fillText(bar.text, 60 * u, height - 105 * u);
  g.font = `600 ${34 * u}px "IBM Plex Sans", Helvetica, Arial, sans-serif`;
  g.fillText(`${S.cry.name}`, 60 * u, 80 * u);
  g.font = `${28 * u}px "IBM Plex Sans", Helvetica, Arial, sans-serif`;
  const w = info.weights;
  const what = w.cages > 0.5 ? 'cages of the natural tiling' : w.cells > 0.5 ? 'unit cells' : 'crystal faces';
  g.fillText(info.cells != null ? `${info.cells.toLocaleString()} unit cell${info.cells === 1 ? '' : 's'} · ${formatLength(info.size)} across${w.cages > 0.5 ? ' · drawn as cages' : ''}`
    : `size ${formatLength(info.size)} · ${what}`, 60 * u, 122 * u);
  const sch = S.growth.schedule;
  if (sch) {
    // name the rates that change: all along when gradual, from the size it happens when sudden
    const changed = S.cry.families.map((f, i) => [f, sch.start[i], sch.end[i]]).filter(([, a, b]) => Math.abs(b / a - 1) > 1e-6);
    const r = x => '×' + +x.toPrecision(2);
    if (changed.length && sch.mode === 'gradual') {
      g.fillText('rates ' + changed.map(([f, a, b]) => `${f.label} ${r(a)} → ${r(b)}`).join(', '), 60 * u, 160 * u);
    } else if (changed.length) {
      const text = `rates changed at ${formatLength(sch.atSize)}: ` + changed.map(([f, a, b]) => `${f.label} ×${+(b / a).toPrecision(2)}`).join(', ');
      const fade = Math.min(1, Math.max(0, (Math.log10(info.size / sch.atSize)) / 0.08));
      if (fade > 0) { g.globalAlpha = fade; g.fillText(text, 60 * u, 160 * u); g.globalAlpha = 1; }
    }
  }
  return { url: canvas ? null : c.toDataURL('image/png'), info };
}
window.mofTilerGrowth = {
  // keep the last frame on screen, drawn all round so it can be turned (as after a preview)
  end: () => endGrowth(),
  // o.changeAt (Angstrom) and o.changeRates ({label or hkl digits: multiplier}): new rates
  // from that size on, e.g. a modulator added part-way through the synthesis
  make: o => {
    o = { ...o };
    if (!o.schedule) { const sch = scheduleFromApi(o); if (sch) o.schedule = sch; }
    for (const k of ['changeAt', 'changeRates', 'rates', 'rateChange']) delete o[k];
    const gr = makeGrowth(o); return { frames: gr.frames, a: gr.a };
  },
  frame: async (k, w, h) => { const r = await growthFrameImage(k, w, h); window.mofTilerGrowth.last = { size: r.info.size, cells: r.info.cells }; return r.url; },
};
// the rate schedule set in Grow: start and end multipliers per family (start from Faces)
let grSched = null;     // { key, start: [...], end: [...] }
function schedFor() {
  if (!S.cry) return null;
  if (!grSched || grSched.key !== S.cry.key || grSched.start.length !== S.cry.families.length)
    grSched = { key: S.cry.key, start: [...S.cry.mult], end: [...S.cry.mult], touched: new Set() };
  // start values follow Faces until changed here
  S.cry.mult.forEach((m, i) => { if (!grSched.touched.has('s' + i)) grSched.start[i] = m; if (!grSched.touched.has('e' + i)) grSched.end[i] = grSched.start[i]; });
  return grSched;
}
function growthOptions() {
  const [w, h] = $('grRes').value.split('x').map(Number);
  const o = { startCells: +$('grStart').value, endSize: +$('grEnd').value, seconds: +$('grSec').value, fps: 30,
    orbit: +$('grOrbit').value, bob: +$('grBob').value, by: $('grBy').value, endCells: +$('grCells').value,
    draw: $('grDraw').value === 'cages' ? 'cages' : 'blocks', blockShape: $('grDraw').value === 'boxes' ? 'box' : 'cell',
    blockColor: $('grBlockCol').value, cellColor: $('grBrick').value };
  const mode = $('grMode').value, sc = schedFor();
  if (mode !== 'constant' && sc) o.schedule = { mode, atSize: +$('grAt').value * 10, start: [...sc.start], end: [...sc.end] };
  return { o, w, h };
}
// a growth path set from elsewhere (the Shapes map): the rates change gradually from start to end
export function setGrowthSchedule(start, end, mode = 'gradual') {
  const sc = schedFor(); if (!sc) return;
  sc.start = [...start]; sc.end = [...end];
  start.forEach((_, i) => { sc.touched.add('s' + i); sc.touched.add('e' + i); });
  $('grMode').value = mode; fillGrowFamilies();
}
// where a growth along the present path actually ends: the face distances of the grown crystal.
// Its shape is the steady-state shape of rates proportional to these distances (Frank–Chernov),
// so the end can be marked on the shape diagram beside the end of the path.
let endCache = { key: null, h: null };
export function growthEnd() {
  if (!S.cry || !growthSchedule()) return null;
  const { o } = growthOptions();
  const opts = { ...o, schedule: o.schedule };
  const key = JSON.stringify([S.cry.key, S.cry.base, S.cry.mult, opts.schedule, opts.by, opts.endCells, opts.endSize, opts.startCells]);
  if (endCache.key === key) return endCache.h;
  let h = null;
  try { const g = new Growth(null, S.cry, opts); h = g.distances(g.tEnd ?? g.path[g.path.length - 1].t); } catch { h = null; }
  endCache = { key, h };
  return h;
}
// the path the growth will follow, when the rates change during it: {start, end, mode} or null
export function growthSchedule() {
  if (!S.cry || $('grMode').value === 'constant') return null;
  const sc = schedFor(); return sc ? { start: sc.start, end: sc.end, mode: $('grMode').value } : null;
}
export function fillGrowFamilies() {
  growByRows();                                   // cages can be picked once there is a tiling
  if (!S.cry) return;
  const sc = schedFor(), box = $('grRates'), mode = $('grMode').value;
  $('grAtRow').hidden = mode !== 'sudden';
  box.hidden = $('grRatesHint').hidden = mode === 'constant';
  const fmt = m => '×' + (m >= 10 ? m.toFixed(0) : m >= 1 ? m.toFixed(2) : m.toPrecision(2));
  box.innerHTML = '<span class="h">family</span><span class="h">start</span><span class="h">end</span>' + S.cry.order.slice(0, 10).map(i =>
    `<span>${S.cry.families[i].label}</span>` +
    ['s', 'e'].map(k => `<span><input type="range" min="-1" max="1" step="0.02" data-k="${k}${i}" value="${Math.log10((k === 's' ? sc.start : sc.end)[i])}"><span class="v">${fmt((k === 's' ? sc.start : sc.end)[i])}</span></span>`).join('')).join('');
  box.querySelectorAll('input[type=range]').forEach(el => {
    const k = el.dataset.k, i = +k.slice(1), arr = k[0] === 's' ? sc.start : sc.end;
    el.oninput = () => { arr[i] = Math.pow(10, +el.value); sc.touched.add(k); el.nextElementSibling.textContent = fmt(arr[i]); };
    el.ondblclick = () => { sc.touched.delete(k); arr[i] = k[0] === 's' ? S.cry.mult[i] : sc.start[i]; el.value = Math.log10(arr[i]); el.nextElementSibling.textContent = fmt(arr[i]); };
  });
}
$('grMode').onchange = () => fillGrowFamilies();
// grow to a size (cages, cells, then the faceted crystal) or to a number of unit cells (cells throughout)
function growByRows() {
  const cells = $('grBy').value === 'cells';
  $('grEndRow').hidden = cells; $('grCellsRow').hidden = !cells;
  $('grDraw').querySelector('option[value=cages]').disabled = !v.data;
  if (!v.data && $('grDraw').value === 'cages') $('grDraw').value = 'blocks';
  $('grByHint').textContent = cells
    ? 'The crystal is the unit cells whose centres are inside its faces; it grows until it holds this many. Each face moves out at its rate (Faces, or the schedule below).'
    : 'Every face starts at the same distance and moves out at its rate (Faces panel). The view zooms out as the crystal grows: cages of the tiling, then unit cells, then the faceted crystal.';
}
$('grBy').onchange = growByRows;
growByRows();
// scripts: growthVideo({rates: {'{111}': [start, end]}, rateChange: 'gradual' | 'sudden', changeAt})
export function scheduleFromApi(o) {
  if (!o.rates && !o.changeRates) return null;
  const start = [...S.cry.mult], end = [...S.cry.mult];
  const idx = lab => { const i = S.cry.families.findIndex(f => f.label === lab || f.hkl.join('') === String(lab).replace(/[{}()\s]/g, ''));
    if (i < 0) throw new Error(`growthVideo(): no face family ${lab}; this crystal has ${S.cry.families.map(f => f.label).join(', ')}`); return i; };
  for (const [lab, r] of Object.entries(o.rates || {})) { const i = idx(lab); const [a, b] = Array.isArray(r) ? r : [r, r]; start[i] = a; end[i] = b; }
  for (const [lab, m] of Object.entries(o.changeRates || {})) end[idx(lab)] = m;     // older form: new rates from changeAt
  const mode = o.rateChange || (o.changeAt != null ? 'sudden' : 'gradual');
  if (mode === 'sudden' && o.changeAt == null) throw new Error('growthVideo(): rateChange "sudden" needs changeAt (Å)');
  return { mode, atSize: o.changeAt, start, end };
}
// Frames drawn one by one into an H.264 MP4 of exactly n / fps seconds (WebCodecs + mp4-muxer).
// frame(k) -> a canvas of w x h; progress(k); stop() -> true to stop early.
export async function encodeMP4(n, fps, w, h, frame, progress = () => {}, stop = () => false) {
  if (!window.VideoEncoder) throw new Error('this browser cannot encode video (WebCodecs)');
  const { Muxer, ArrayBufferTarget } = await import('../vendor/mp4-muxer.mjs');
  const codec = w * h > 1920 * 1088 ? 'avc1.640034' : 'avc1.640028';
  const cfg = { codec, width: w, height: h, bitrate: Math.round(w * h * fps * 0.15), framerate: fps };
  if (!(await VideoEncoder.isConfigSupported(cfg)).supported) throw new Error('H.264 encoding not available in this browser');
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: w, height: h, frameRate: fps }, fastStart: 'in-memory' });
  let fail = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => (fail = e) });
  enc.configure(cfg);
  for (let k = 0; k < n && !stop() && !fail; k++) {
    const canvas = await frame(k);
    const vf = new VideoFrame(canvas, { timestamp: Math.round(k * 1e6 / fps), duration: Math.round(1e6 / fps) });
    enc.encode(vf, { keyFrame: k % (fps * 2) === 0 });
    vf.close();
    if (enc.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 0));
    progress(k);
  }
  if (!stop() && !fail) showProgress('Finishing the video…', null);
  await enc.flush();
  if (fail) throw fail;
  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}
let grStop = false;
async function runGrowth(record) {
  if (!S.cry) return;
  const { o, w, h } = growthOptions();
  window.mofTilerGrowth.make(o);
  const n = S.growth.frames;
  const canvas = document.createElement('canvas');
  // preferred: encode frames with exact timestamps (WebCodecs + MP4), so the video has the
  // set length however long each frame takes to draw; else the browser's recorder
  if (record && window.VideoEncoder) {
    grStop = false; $('grStop').disabled = false; $('grPlay').disabled = $('grRec').disabled = true;
    busy('Recording');
    try {
      const blob = await encodeMP4(n, S.growth.o.fps, w, h, async k => { await growthFrameImage(k, w, h, canvas); return canvas; }, k => progress(`Recording: frame ${k + 1} of ${n}`, (k + 1) / n), () => grStop);
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${S.cry.name}-growth.mp4`; a.click();
    } catch (err) {
      toast('Could not record: ' + err.message, 6000);
    } finally {
      done(); $('grStop').disabled = true; $('grPlay').disabled = $('grRec').disabled = false; endGrowth();
    }
    return;
  }
  let rec = null, chunks = [], track = null;
  if (record) {
    const stream = canvas.captureStream(0);
    track = stream.getVideoTracks()[0];
    const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
    if (!type) { toast('This browser cannot record video', 5000); return; }
    rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.round(w * h * 30 * 0.12) });
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.start();
  }
  grStop = false; $('grStop').disabled = false; $('grPlay').disabled = $('grRec').disabled = true;
  try {
    // a preview keeps to the clock: when a frame takes longer than its turn, the next ones
    // are skipped, so it lasts as long as the video will. Recording draws every frame.
    const start = performance.now(), fps = S.growth.o.fps;
    for (let k = 0; k < n && !grStop;) {
      const t0 = performance.now();
      if (record) {
        await growthFrameImage(k, w, h, canvas);
        track.requestFrame();
      } else S.growth.renderFrame(k);
      if (k === 0) busy('Playing'); progress(`${record ? 'Recording' : 'Playing'}: frame ${k + 1} of ${n}`, (k + 1) / n);
      if (record) {
        await new Promise(r => setTimeout(r, Math.max(0, 1000 / fps - (performance.now() - t0))));
        k++;
      } else {
        const next = k + 1, due = start + next * 1000 / fps, now = performance.now();
        if (now < due) { await new Promise(r => setTimeout(r, due - now)); k = next; }
        else { await nextFrame(); k = Math.max(next, Math.min(n - 1, Math.floor((performance.now() - start) * fps / 1000))); }
      }
    }
  } finally {
    done();
    $('grStop').disabled = true; $('grPlay').disabled = $('grRec').disabled = false;
    if (rec) {
      await new Promise(r => { rec.onstop = r; rec.stop(); });
      const blob = new Blob(chunks, { type: rec.mimeType });
      const ext = rec.mimeType.includes('mp4') ? 'mp4' : 'webm';
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${S.cry.name}-growth.${ext}`; a.click();
    }
    endGrowth();
  }
}
// the growth stops on its last frame (the grown crystal); Reset goes back to the crystal of
// the Faces panel. A recording drew its frames off screen: show its last frame here too.
function endGrowth() {
  if (S.growth) {
    const k = S.growth.frames - 1;
    S.growth.cull = false;                          // it can be turned now: draw it all round
    S.growth.renderFrame(k);
    S.growthShape = S.growth.shapeAt(S.growth._t);      // the moment the last frame shows
  }
  S.viewKind = 'growth';
  $('grReset').disabled = false;
}
$('grReset').onclick = () => { $('grReset').disabled = true; drawCrystal(true); };
// the growth video as a file, for the API: o = mofTilerGrowth.make options plus {w, h}
export async function growthVideoFile(o = {}) {
  const { w = 1920, h = 1080, ...rest } = o;
  window.mofTilerGrowth.make(rest);
  const canvas = document.createElement('canvas'), n = S.growth.frames;
  busy('Recording the growth');
  try {
    const data = await encodeMP4(n, S.growth.o.fps, w, h, async k => { await growthFrameImage(k, w, h, canvas); return canvas; }, k => progress(`Recording: frame ${k + 1} of ${n}`, (k + 1) / n));
    return { name: `${S.cry.name}-growth.mp4`, type: 'video/mp4', data };
  } finally { done(); drawCrystal(true); }
}
$('grPlay').onclick = () => runGrowth(false);
$('grRec').onclick = () => runGrowth(true);
$('grStop').onclick = () => (grStop = true);
