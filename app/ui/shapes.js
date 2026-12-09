// Crystal → Shapes: which crystal shapes the face rates can give, found by trying many rates.
//
// The shape depends only on the ratios of the face families' rates. The search varies the
// rates of the K most important families (the slowest by the model; each ×0.1 to ×10, the
// range of the Faces sliders; the others stay as set in Faces), computes the Wulff shape of
// each, and sorts the shapes into kinds by which families show on them (at least 2% of the
// surface). The result is a gallery of the kinds, with how much of the tried rates gives each
// one, and a map: two families' rates across and up, coloured by kind (or by how elongated
// the crystal is), with the present rates marked. Click a kind or a point to use its rates.
import * as THREE from '../vendor/three.module.js';
import { LOOK, surface } from '../look.js';
import { shapeFaces } from '../meshes.js';
import { wulffShape } from '../morphology.js';
import { $, S, nextFrame, progress, toast, v, withBusy } from './core.js';
import { drawCrystal, growthSchedule, setGrowthSchedule } from './crystal.js';

const SHARE = 0.05;          // a family counts on a shape when it has this share of the surface
const RARE = 0.005;          // kinds met in fewer of the tries are listed together, not one by one
const KIND_COLORS = ['#4e79a7', '#f28e2b', '#59a14f', '#e15759', '#76b7b2', '#edc948', '#b07aa1', '#ff9da7', '#9c755f', '#bab0ac', '#2f4b7c', '#a05195'];
const THUMB = 76;
let result = null;           // { key, fams, kinds: [...], samples }
let mapData = null;          // { key, x, y, n, cells: [kind index per cell], elong: [...] }

new ResizeObserver(() => paintMap()).observe($('shMap'));
const cryKey = () => S.cry ? `${S.cry.key}|${document.querySelector('input[name=cryModel]:checked')?.value}|${S.cry.families.length}` : '';
const shapeFor = mult => wulffShape(S.cry.families, S.cry.cell, S.cry.families.map((_, i) => S.cry.base[i] * mult[i]));
// which families show, in the order of their importance: the kind of shape
function signature(shape) {
  const tot = shape.areaByFamily.reduce((a, b) => a + b, 0) || 1;
  return S.cry.order.filter(i => shape.areaByFamily[i] / tot >= SHARE);
}
// the shape's spread along its three main axes: square roots of the eigenvalues of the
// vertices' covariance, largest first (equal for every cubic shape, so cubes are not "long")
function spreads(shape) {
  const P = shape.vertices; if (P.length < 4) return [1, 1, 1];
  const c = P.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / P.length);
  let a = 0, b = 0, cc = 0, d = 0, e = 0, f = 0;          // xx yy zz xy xz yz
  for (const p of P) { const x = p.x - c.x, y = p.y - c.y, z = p.z - c.z; a += x * x; b += y * y; cc += z * z; d += x * y; e += x * z; f += y * z; }
  // eigenvalues of a symmetric 3 × 3 matrix (trigonometric method)
  const p1 = d * d + e * e + f * f, q = (a + b + cc) / 3;
  let ev;
  if (p1 < 1e-14 * (a + b + cc) ** 2) ev = [a, b, cc];
  else {
    const p2 = (a - q) ** 2 + (b - q) ** 2 + (cc - q) ** 2 + 2 * p1, pp = Math.sqrt(p2 / 6);
    const B = [[(a - q) / pp, d / pp, e / pp], [d / pp, (b - q) / pp, f / pp], [e / pp, f / pp, (cc - q) / pp]];
    const r = (B[0][0] * (B[1][1] * B[2][2] - B[1][2] * B[2][1]) - B[0][1] * (B[1][0] * B[2][2] - B[1][2] * B[2][0]) + B[0][2] * (B[1][0] * B[2][1] - B[1][1] * B[2][0])) / 2;
    const phi = r <= -1 ? Math.PI / 3 : r >= 1 ? 0 : Math.acos(r) / 3;
    const e1 = q + 2 * pp * Math.cos(phi), e3 = q + 2 * pp * Math.cos(phi + 2 * Math.PI / 3);
    ev = [e1, 3 * q - e1 - e3, e3];
  }
  return ev.map(x => Math.sqrt(Math.max(x, 1e-18))).sort((x, y) => y - x);
}
// how elongated: the longest main axis over the shortest
function elongation(shape) { const s = spreads(shape); return s[0] / s[2]; }
// rod (one long axis), plate (one short one) or block (about as wide as long)
function habit(shape) {
  const [l, m, n] = spreads(shape);
  if (l / n < 1.3) return 'block';
  return l / m > m / n ? 'rod' : 'plate';
}

// the families varied: the K most important that can show within the slider range
function chooseFamilies(K) {
  return S.cry.order.slice(0, Math.min(K, S.cry.families.length));
}
// quasi-random points in [-1, 1]^K (Halton), so few samples still cover the space evenly
function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
const PRIMES = [2, 3, 5, 7, 11, 13, 17, 19];

export async function exploreShapes({ families = 5, samples = 2000 } = {}) {
  if (!S.cry) throw new Error('no crystal: open a CIF or a tiling first');
  const fams = chooseFamilies(Math.max(2, Math.min(8, families)));
  const kinds = new Map();
  return withBusy('Trying face rates', async () => {
    for (let s = 0; s < samples; s++) {
      const mult = [...S.cry.mult];
      fams.forEach((f, k) => { mult[f] = Math.pow(10, 2 * halton(s + 1, PRIMES[k]) - 1); });
      let shape; try { shape = shapeFor(mult); } catch { continue; }
      const sig = signature(shape), key = sig.join(',');
      if (!kinds.has(key)) kinds.set(key, { sig, count: 0, samples: [], e: [] });
      const kd = kinds.get(key); kd.count++; kd.e.push(elongation(shape));
      // keep the sample that best represents the kind: the one whose rates are most central
      // (closest to the mean of the kind's log-rates, found after the search)
      kd.samples.push(fams.map(f => Math.log10(mult[f])));
      if (s % 100 === 99) { progress(`Trying face rates: ${s + 1} of ${samples} · ${kinds.size} kinds of shape`, (s + 1) / samples); await nextFrame(); }
    }
    const list = [...kinds.values()].sort((a, b) => b.count - a.count).map((kd, i) => {
      const mean = fams.map((_, k) => kd.samples.reduce((a, x) => a + x[k], 0) / kd.samples.length);
      const best = kd.samples.reduce((b, x) => { const d = x.reduce((a, y, k) => a + (y - mean[k]) ** 2, 0); return d < b.d ? { d, x } : b; }, { d: Infinity }).x;
      const mult = [...S.cry.mult]; fams.forEach((f, k) => { mult[f] = Math.pow(10, best[k]); });
      const shape = shapeFor(mult);
      const es = kd.e.sort((a, b) => a - b);
      return { sig: kd.sig, label: kd.sig.map(f => S.cry.families[f].label).join(' + '), share: kd.count / samples, mult,
        elongation: [es[0], es[Math.floor(es.length / 2)], es[es.length - 1]], habit: habit(shape), color: KIND_COLORS[i % KIND_COLORS.length], shape };
    });
    // the rare kinds (a family just at the threshold, a corner of the rate space): one line
    const main = list.filter(k => k.share >= RARE), rare = list.filter(k => k.share < RARE);
    result = { key: cryKey(), fams, kinds: main, rare, samples };
    renderThumbs();
    render();                       // shows the map's panel, so the map has a size
    await nextFrame();
    await drawMap(true);
    render();
    return list;
  });
}

// pictures of each kind, drawn like the shelf's tiles: in a corner of the viewer's canvas
function renderThumbs() {
  if (!result) return;
  const r = v.renderer, pr = r.getPixelRatio(), px = Math.round(THUMB * pr), H = r.domElement.height;
  if (r.domElement.width < px || H < px) return;
  const scene = new THREE.Scene();
  scene.environment = LOOK.env > 0 && !LOOK.flat ? v.envMap : null;
  scene.add(new THREE.AmbientLight(0xffffff, LOOK.fill));
  const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 1e6);
  const hl = new THREE.DirectionalLight(0xffffff, LOOK.key); hl.position.set(...LOOK.lightDir); cam.add(hl); scene.add(cam);
  const oldClear = r.getClearColor(new THREE.Color()), oldA = r.getClearAlpha(), oldPlanes = r.clippingPlanes;
  r.clippingPlanes = []; r.setScissorTest(true); r.setViewport(0, 0, THUMB, THUMB); r.setScissor(0, 0, THUMB, THUMB); r.setClearColor(0xffffff, 0);
  // look from where the main view looks, so the pictures match the crystal on screen
  const dir = v.camera.position.clone().sub(v.controls.target).normalize();
  for (const kd of result.kinds) {
    const { meshes, edges } = shapeFaces(kd.shape, fam => surface(S.cry.colors[fam] || '#cccccc', { side: THREE.DoubleSide, flatShading: true, polygonOffset: true, shine: 0.12 }));
    const g = new THREE.Group(); meshes.forEach(m => g.add(m));
    const lg = new THREE.BufferGeometry().setFromPoints(edges); g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: LOOK.outline })));
    scene.add(g);
    const R = Math.max(...kd.shape.vertices.map(p => p.length()));
    cam.position.copy(dir).multiplyScalar(R / Math.tan(12 * Math.PI / 180) * 1.05); cam.up.copy(v.camera.up); cam.lookAt(0, 0, 0);
    cam.near = R * 0.05; cam.far = R * 50; cam.updateProjectionMatrix();
    r.clear(); r.render(scene, cam);
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    cv.getContext('2d').drawImage(r.domElement, 0, H - px, px, px, 0, 0, px, px);
    kd.thumb = cv.toDataURL('image/png');
    scene.remove(g); g.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); });
  }
  r.setScissorTest(false); r.setClearColor(oldClear, oldA); r.clippingPlanes = oldPlanes;
  r.setViewport(0, 0, r.domElement.width / pr, H / pr); v.render();
}

// the map: rates of two families across and up (log, ×0.1 to ×10), the others as set
const N = 48;
async function drawMap(recompute = false) {
  if (!result || !S.cry) return;
  const x = +$('shX').value, y = +$('shY').value;
  const key = `${result.key}|${x}|${y}|${S.cry.mult.join()}`;
  if (recompute || !mapData || mapData.key !== key) {
    const kindOf = new Map(result.kinds.map((k, i) => [k.sig.join(','), i]));
    const cells = new Int16Array(N * N), elong = new Float32Array(N * N);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const mult = [...S.cry.mult];
        mult[x] = Math.pow(10, -1 + 2 * (i + 0.5) / N); mult[y] = Math.pow(10, 1 - 2 * (j + 0.5) / N);
        let shape; try { shape = shapeFor(mult); } catch { cells[j * N + i] = -1; continue; }
        const sig = signature(shape).join(',');
        if (!kindOf.has(sig)) {          // a kind the search did not meet (other families held elsewhere)
          const kd = { sig: sig.split(',').map(Number), label: sig.split(',').map(f => S.cry.families[+f].label).join(' + '), share: 0, mult, elongation: [0, 0, 0], habit: habit(shape), color: KIND_COLORS[result.kinds.length % KIND_COLORS.length], shape, mapOnly: true };
          result.kinds.push(kd); kindOf.set(sig, result.kinds.length - 1);
        }
        cells[j * N + i] = kindOf.get(sig); elong[j * N + i] = elongation(shape);
      }
      if (j % 8 === 7) await nextFrame();
    }
    mapData = { key, x, y, cells, elong };
    if (result.kinds.some(k => k.mapOnly && !k.thumb)) renderThumbs();
  }
  paintMap();
}
function paintMap() {
  const cv = $('shMap'); if (!cv || !mapData) return;
  const W = cv.width = cv.clientWidth * devicePixelRatio, Hh = cv.height = cv.clientWidth * devicePixelRatio;
  const g = cv.getContext('2d'), cw = W / N, ch = Hh / N, byE = $('shColour').value === 'elongation';
  const eMax = Math.max(3, ...mapData.elong);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = mapData.cells[j * N + i];
    if (byE) { const t = Math.min(1, Math.log(mapData.elong[j * N + i]) / Math.log(eMax)); g.fillStyle = `hsl(${220 - 200 * t} 60% ${88 - 40 * t}%)`; }
    else g.fillStyle = k >= 0 ? result.kinds[k].color : '#ddd';
    g.fillRect(Math.floor(i * cw), Math.floor(j * ch), Math.ceil(cw), Math.ceil(ch));
  }
  // borders between kinds
  g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = devicePixelRatio;
  g.beginPath();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = mapData.cells[j * N + i];
    if (i + 1 < N && mapData.cells[j * N + i + 1] !== k) { g.moveTo((i + 1) * cw, j * ch); g.lineTo((i + 1) * cw, (j + 1) * ch); }
    if (j + 1 < N && mapData.cells[(j + 1) * N + i] !== k) { g.moveTo(i * cw, (j + 1) * ch); g.lineTo((i + 1) * cw, (j + 1) * ch); }
  }
  g.stroke();
  // ×1 lines and the present rates
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.setLineDash([4 * devicePixelRatio, 4 * devicePixelRatio]);
  g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, Hh); g.moveTo(0, Hh / 2); g.lineTo(W, Hh / 2); g.stroke(); g.setLineDash([]);
  const px = (Math.log10(S.cry.mult[mapData.x]) + 1) / 2 * W, py = (1 - (Math.log10(S.cry.mult[mapData.y]) + 1) / 2) * Hh;
  // the growth path (Grow → Rates during growth): from its start rates to its end rates
  const path = growthSchedule();
  if (path) {
    const at = m => [(Math.log10(m[mapData.x]) + 1) / 2 * W, (1 - (Math.log10(m[mapData.y]) + 1) / 2) * Hh];
    const [sx, sy] = at(path.start), [ex, ey] = at(path.end), u = devicePixelRatio;
    if (Math.hypot(ex - sx, ey - sy) > 4 * u) {
      g.strokeStyle = '#111'; g.fillStyle = '#111'; g.lineWidth = 2.5 * u;
      if (path.mode === 'sudden') g.setLineDash([6 * u, 4 * u]);
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke(); g.setLineDash([]);
      const a = Math.atan2(ey - sy, ex - sx);
      g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex - 12 * u * Math.cos(a - 0.4), ey - 12 * u * Math.sin(a - 0.4)); g.lineTo(ex - 12 * u * Math.cos(a + 0.4), ey - 12 * u * Math.sin(a + 0.4)); g.closePath(); g.fill();
    }
  }
  g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 2 * devicePixelRatio;
  g.beginPath(); g.arc(px, py, 6 * devicePixelRatio, 0, 2 * Math.PI); g.fill(); g.stroke();
  $('shXLab').textContent = `${S.cry.families[mapData.x].label} rate →`;
  $('shYLab').textContent = `${S.cry.families[mapData.y].label} rate →`;
  $('shMapHint').textContent = byE
    ? `Shading: how elongated the crystal is (pale: as wide as long; dark: up to ${eMax.toFixed(1)} × longer than wide).`
    : 'Colours: the kinds of shape below (the stripe on each card). The dot is the present rates; click to move it. Shift-click: grow from the dot to there (the arrow; Grow → Preview).';
}

function render() {
  const ok = !!S.cry, have = ok && result && result.key === cryKey();
  $('shRun').disabled = !ok;
  $('shOut').hidden = !have;
  if (!ok) return;
  // the axis menus: the families varied
  const fams = have ? result.fams : chooseFamilies(+$('shK').value);
  for (const id of ['shX', 'shY']) {
    const sel = $(id), cur = sel.value;
    sel.innerHTML = fams.map(f => `<option value="${f}">${S.cry.families[f].label}</option>`).join('');
    sel.value = fams.map(String).includes(cur) ? cur : String(fams[id === 'shX' ? 0 : Math.min(1, fams.length - 1)]);
  }
  if (!have) return;
  const cur = signature(S.cry.shape || shapeFor(S.cry.mult)).join(',');
  $('shSummary').textContent = `${result.kinds.filter(k => !k.mapOnly).length} kinds of shape from ${result.samples.toLocaleString()} sets of rates: ` +
    `${result.fams.map(f => S.cry.families[f].label).join(', ')} each ×0.1 to ×10; the other families as set in Faces.`;
  $('shKinds').innerHTML = result.kinds.map((k, i) =>
    `<button class="shkind${k.sig.join(',') === cur ? ' on' : ''}" data-i="${i}" title="Use these rates" style="border-left-color:${k.color}">` +
    (k.thumb ? `<img alt="" src="${k.thumb}" width="${THUMB}" height="${THUMB}">` : '<span class="noimg"></span>') +
    `<span class="shtxt"><span class="shlab">${k.label}</span>` +
    `<span class="hint">${k.mapOnly ? 'on the map only' : `${(100 * k.share).toFixed(k.share < 0.01 ? 1 : 0)}% of the rates tried`} · ${k.habit}` +
    (k.mapOnly || k.elongation[2] < 1.15 ? '' : `, ${k.elongation[1].toFixed(1)}× as long as wide` + (k.elongation[2] / k.elongation[0] > 1.3 ? ` (${k.elongation[0].toFixed(1)}–${k.elongation[2].toFixed(1)})` : '')) + '</span></span></button>').join('');
  if (result.rare.length) $('shKinds').insertAdjacentHTML('beforeend', `<div class="hint">and ${result.rare.length} rare kinds (each under ${100 * RARE}% of the rates tried): ${result.rare.slice(0, 6).map(k => k.label).join('; ')}${result.rare.length > 6 ? '…' : ''}</div>`);
  $('shKinds').querySelectorAll('.shkind').forEach(b => (b.onclick = () => useRates(result.kinds[+b.dataset.i].mult)));
}
function useRates(mult) {
  S.cry.mult = [...mult]; $('families').dataset.key = '';
  drawCrystal(); if (!v.lock) v.fitTight();
  drawMap().then(render);
}

$('shRun').onclick = () => exploreShapes({ families: +$('shK').value, samples: +$('shN').value }).catch(err => toast(err.message, 6000));
for (const id of ['shX', 'shY']) $(id).onchange = () => drawMap().then(render);
$('shColour').onchange = () => paintMap();
$('shMap').onclick = e => {
  if (!mapData) return;
  const r = $('shMap').getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
  const mult = [...S.cry.mult];
  mult[mapData.x] = Math.pow(10, -1 + 2 * fx); mult[mapData.y] = Math.pow(10, 1 - 2 * fy);
  if (e.shiftKey) {
    // a growth path: the crystal starts at the dot's rates and ends at these, changing gradually
    setGrowthSchedule(S.cry.mult, mult, 'gradual'); paintMap();
    toast('Growth path set: Grow → Preview shows the crystal changing along the arrow', 5000);
    return;
  }
  useRates(mult);
};
$('shMap').onmousemove = e => {
  if (!mapData) return;
  const r = $('shMap').getBoundingClientRect();
  const i = Math.min(N - 1, Math.floor((e.clientX - r.left) / r.width * N)), j = Math.min(N - 1, Math.floor((e.clientY - r.top) / r.height * N));
  const k = mapData.cells[j * N + i], fx = -1 + 2 * (i + 0.5) / N, fy = 1 - 2 * (j + 0.5) / N;
  $('shMap').title = `${S.cry.families[mapData.x].label} ×${(10 ** fx).toPrecision(2)}, ${S.cry.families[mapData.y].label} ×${(10 ** fy).toPrecision(2)}: ` +
    (k >= 0 ? `${result.kinds[k].label} (${mapData.elong[j * N + i].toFixed(1)}× long)` : 'no shape');
};
$('shK').onchange = () => render();
// keep in step with the crystal: a new structure or model clears the search; the dot follows the rates
export function shapesRefresh() {
  if (result && result.key !== cryKey()) { result = null; mapData = null; }
  render();
  if (result && !$('shOut').hidden) drawMap().catch(() => {});
}
// for the API: the kinds found, without the pictures
export const apiShapes = async (o = {}) => {
  const list = await exploreShapes({ families: o.families ?? 5, samples: o.samples ?? 2000 });
  if (o.use != null) { const k = list[o.use]; if (!k) throw new Error(`shapes(): no kind ${o.use}; found ${list.length}`); useRates(k.mult); }
  return { varied: result.fams.map(f => S.cry.families[f].label), samples: result.samples,
    kinds: list.map(k => ({ families: k.sig.map(f => S.cry.families[f].label), share: +k.share.toFixed(4), habit: k.habit,
      elongation: +k.elongation[1].toFixed(2), rates: Object.fromEntries(S.cry.families.map((f, i) => [f.label, +k.mult[i].toPrecision(3)]).filter(([, m]) => m !== 1)) })) };
};
// the crystal changed (rates, model, structure): the map's dot moves, a new crystal clears the
// search. Only while the Shapes panel is open: the map is recomputed when the other rates change
document.addEventListener('mof:crystal', () => { if ($('shRun').offsetParent) shapesRefresh(); else render(); });
document.querySelector('.step[data-step=shapes]').addEventListener('click', () => requestAnimationFrame(() => shapesRefresh()));
