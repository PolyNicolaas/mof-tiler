// Crystal → Shapes: which crystal shapes the face rates can give, found by trying many rates.
//
// The shape depends only on the ratios of the face families' rates. The search varies the
// rates of the K most important families (the slowest by the model; each ×0.1 to ×10, the
// range of the Faces sliders; the others stay as set in Faces), computes the Wulff shape of
// each, and sorts the shapes into kinds by which families show on them (at least 5% of the
// surface, or any area at all). The result is a gallery of the kinds, with how much of the
// tried rates gives each one, and a shape diagram (Salvalaglio et al., Angew. Chem. Int. Ed.
// 2013, 52, 13369): two families' rates across and up, coloured by kind (or by how elongated
// the crystal is), with the lines where a face appears or disappears and the present rates
// marked. The axes are multipliers of the model's rates, or, as in the literature, ratios to
// a reference family's rate. Click a kind or a point to use its rates. A measured crystal
// (face areas or length : width : thickness) can be fitted: the rates whose steady-state shape
// matches it (Frank–Chernov: the shape gives the relative rates back).
import * as THREE from '../vendor/three.module.js';
import { LOOK, surface } from '../look.js';
import { shapeFaces } from '../meshes.js';
import { wulffShape } from '../morphology.js';
import { $, S, nextFrame, progress, toast, v, withBusy } from './core.js';
import { drawCrystal, growthEnd, growthSchedule, setGrowthSchedule } from './crystal.js';

const SHARE = 0.05;          // a family counts on a shape when it has this share of the surface
const PRESENT = 1e-3;        // ... or, counting any area, at least this (above rounding)
const RARE = 0.005;          // kinds met in fewer of the tries are listed together, not one by one
const KIND_COLORS = ['#4e79a7', '#f28e2b', '#59a14f', '#e15759', '#76b7b2', '#edc948', '#b07aa1', '#ff9da7', '#9c755f', '#bab0ac', '#2f4b7c', '#a05195'];
const THUMB = 76;
let result = null;           // { key, fams, kinds: [...], samples }
let mapData = null;          // { key, x, y, n, cells: [kind index per cell], elong: [...] }

new ResizeObserver(() => paintMap()).observe($('shMap'));
const cryKey = () => S.cry ? `${S.cry.key}|${document.querySelector('input[name=cryModel]:checked')?.value}|${S.cry.contrast}|${S.cry.families.length}|${$('shCount').value}` : '';
const shapeFor = mult => wulffShape(S.cry.families, S.cry.cell, S.cry.families.map((_, i) => S.cry.base[i] * mult[i]));
// which families show, in the order of their importance: the kind of shape
const shareCut = () => ($('shCount').value === 'any' ? PRESENT : SHARE);
function signature(shape, cut = shareCut()) {
  const tot = shape.areaByFamily.reduce((a, b) => a + b, 0) || 1;
  return S.cry.order.filter(i => shape.areaByFamily[i] / tot >= cut);
}
// the families with any area (bit i for family i, the first 30)
function presence(shape) {
  const tot = shape.areaByFamily.reduce((a, b) => a + b, 0) || 1;
  let m = 0; shape.areaByFamily.forEach((a, i) => { if (i < 30 && a / tot >= PRESENT) m |= 1 << i; });
  return m;
}
// The map's axes. 'mult': log10 of the multiplier on the model's rate (0 = the model).
// 'ratio': log10 of the family's rate over the reference family's rate (0 = equal rates), as in
// Salvalaglio et al. 2013; then the regions do not depend on the rate model, which only places
// the model's point. Both span two decades (-1 to 1).
const axisMode = () => $('shAxes').value;
const refFam = () => +$('shRef').value;
const rate = (m, f) => S.cry.base[f] * m[f];
function axisMult(f, u, m) {
  return axisMode() === 'ratio' ? Math.pow(10, u) * rate(m, refFam()) / S.cry.base[f] : Math.pow(10, u);
}
function axisPos(f, m) {
  return axisMode() === 'ratio' ? Math.log10(rate(m, f) / rate(m, refFam())) : Math.log10(m[f]);
}
// the same position for a crystal given by its face distances h (rates proportional to h)
function axisPosH(f, h, m) {
  const r = h[f] / h[refFam()];
  return axisMode() === 'ratio' ? Math.log10(r) : Math.log10(r * rate(m, refFam()) / S.cry.base[f]);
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
    result = { key: cryKey(), fams, kinds: main, rare, samples }; mapData = null;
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
  const key = `${result.key}|${x}|${y}|${axisMode()}|${refFam()}|${S.cry.mult.join()}`;
  if (recompute || !mapData || mapData.key !== key) {
    const kindOf = new Map(result.kinds.map((k, i) => [k.sig.join(','), i]));
    const cells = new Int16Array(N * N), elong = new Float32Array(N * N), present = new Int32Array(N * N);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const mult = [...S.cry.mult];
        mult[x] = axisMult(x, -1 + 2 * (i + 0.5) / N, S.cry.mult); mult[y] = axisMult(y, 1 - 2 * (j + 0.5) / N, S.cry.mult);
        let shape; try { shape = shapeFor(mult); } catch { cells[j * N + i] = -1; continue; }
        present[j * N + i] = presence(shape);
        const sig = signature(shape).join(',');
        if (!kindOf.has(sig)) {          // a kind the search did not meet (other families held elsewhere)
          const kd = { sig: sig.split(',').map(Number), label: sig.split(',').map(f => S.cry.families[+f].label).join(' + '), share: 0, mult, elongation: [0, 0, 0], habit: habit(shape), color: KIND_COLORS[result.kinds.length % KIND_COLORS.length], shape, mapOnly: true };
          result.kinds.push(kd); kindOf.set(sig, result.kinds.length - 1);
        }
        cells[j * N + i] = kindOf.get(sig); elong[j * N + i] = elongation(shape);
      }
      if (j % 8 === 7) await nextFrame();
    }
    mapData = { key, x, y, cells, elong, present };
    if (result.kinds.some(k => k.mapOnly && !k.thumb)) renderThumbs();
  }
  paintMap();
}
let fitted = null;              // { mult, target, err }: a measured crystal fitted to rates
function paintMap() {
  const cv = $('shMap'); if (!cv || !mapData || !result) return;
  const W = cv.width = cv.clientWidth * devicePixelRatio, Hh = cv.height = cv.clientWidth * devicePixelRatio;
  const g = cv.getContext('2d'), cw = W / N, ch = Hh / N, byE = $('shColour').value === 'elongation';
  const eMax = Math.max(3, ...mapData.elong);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = mapData.cells[j * N + i];
    if (byE) { const t = Math.min(1, Math.log(mapData.elong[j * N + i]) / Math.log(eMax)); g.fillStyle = `hsl(${220 - 200 * t} 60% ${88 - 40 * t}%)`; }
    else g.fillStyle = (k >= 0 && result.kinds[k]?.color) || '#ddd';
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
  // where each face appears or disappears (Salvalaglio's "+/− {hkl}" lines), in the face's colour
  const u = devicePixelRatio;
  if ($('shLines').checked) {
    const P = mapData.present, seen = new Map();
    for (let f = 0; f < Math.min(30, S.cry.families.length); f++) {
      const bit = 1 << f, segs = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const a = P[j * N + i] & bit;
        if (i + 1 < N && (P[j * N + i + 1] & bit) !== a) segs.push([(i + 1) * cw, j * ch, (i + 1) * cw, (j + 1) * ch]);
        if (j + 1 < N && (P[(j + 1) * N + i] & bit) !== a) segs.push([i * cw, (j + 1) * ch, (i + 1) * cw, (j + 1) * ch]);
      }
      if (!segs.length) continue;
      g.strokeStyle = S.cry.colors[f] || '#333'; g.lineWidth = 2.5 * u;
      g.beginPath(); for (const [a, b, c, d] of segs) { g.moveTo(a, b); g.lineTo(c, d); } g.stroke();
      seen.set(f, segs);
    }
    g.font = `${11 * u}px system-ui, sans-serif`; g.textBaseline = 'middle';
    // each label on its own line, as far as it can be from the labels already placed and from
    // where lines meet (other families' lines), so they do not pile up at a junction
    const placed = [], others = f => [...seen].filter(([o]) => o !== f).flatMap(([, sg]) => sg);
    for (const [f, segs] of seen) {
      const oth = others(f), mids = segs.map(([a, b, c, d]) => [(a + c) / 2, (b + d) / 2]);
      let bestSeg = segs[0], bestD = -1;
      mids.forEach(([mx, my], k) => {
        let dmin = Infinity;
        for (const [qx, qy] of placed) dmin = Math.min(dmin, Math.hypot(mx - qx, my - qy));
        for (let q = 0; q < oth.length; q += 3) dmin = Math.min(dmin, 1.5 * Math.hypot(mx - (oth[q][0] + oth[q][2]) / 2, my - (oth[q][1] + oth[q][3]) / 2));
        dmin = Math.min(dmin, mx, W - mx, my, Hh - my);
        if (dmin > bestD) { bestD = dmin; bestSeg = segs[k]; }
      });
      const [a, b, c, d] = bestSeg; placed.push([(a + c) / 2, (b + d) / 2]);
      const t = `±${S.cry.families[f].label}`, tw = g.measureText(t).width;
      const lx = Math.min(W - tw - 3 * u, Math.max(3 * u, (a + c) / 2 - tw / 2)), ly = Math.min(Hh - 8 * u, Math.max(8 * u, (b + d) / 2));
      g.lineWidth = 3 * u; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(t, lx, ly);
      g.fillStyle = '#111'; g.fillText(t, lx, ly);
    }
  }
  // the zero lines: the model's rates (multipliers) or equal rates (ratios)
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = u; g.setLineDash([4 * u, 4 * u]);
  g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, Hh); g.moveTo(0, Hh / 2); g.lineTo(W, Hh / 2); g.stroke(); g.setLineDash([]);
  const toPx = (ux, uy) => [Math.min(W, Math.max(0, (ux + 1) / 2 * W)), Math.min(Hh, Math.max(0, (1 - (uy + 1) / 2) * Hh))];
  const atM = m => toPx(axisPos(mapData.x, m), axisPos(mapData.y, m));
  // the model's rates, when the axes are ratios: a cross
  if (axisMode() === 'ratio') {
    const ones = S.cry.families.map(() => 1), [mx, my] = atM(ones);
    g.strokeStyle = '#111'; g.lineWidth = 2 * u;
    g.beginPath(); g.moveTo(mx - 6 * u, my); g.lineTo(mx + 6 * u, my); g.moveTo(mx, my - 6 * u); g.lineTo(mx, my + 6 * u); g.stroke();
  }
  // the growth path (Grow → Rates during growth): from its start rates to its end rates. The
  // arrow is the steady-state trajectory (the shape of a crystal grown fully at each set of rates
  // on it); the open square is where the growing crystal actually ends, which lags behind
  const path = growthSchedule();
  if (path) {
    const [sx, sy] = atM(path.start), [ex, ey] = atM(path.end);
    if (Math.hypot(ex - sx, ey - sy) > 4 * u) {
      g.strokeStyle = '#111'; g.fillStyle = '#111'; g.lineWidth = 2.5 * u;
      if (path.mode === 'sudden') g.setLineDash([6 * u, 4 * u]);
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke(); g.setLineDash([]);
      const a = Math.atan2(ey - sy, ex - sx);
      g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex - 12 * u * Math.cos(a - 0.4), ey - 12 * u * Math.sin(a - 0.4)); g.lineTo(ex - 12 * u * Math.cos(a + 0.4), ey - 12 * u * Math.sin(a + 0.4)); g.closePath(); g.fill();
      const h = growthEnd();
      if (h) {
        const [hx, hy] = toPx(axisPosH(mapData.x, h, path.end), axisPosH(mapData.y, h, path.end));
        g.lineWidth = 2 * u; g.strokeStyle = '#111'; g.fillStyle = 'rgba(255,255,255,.85)';
        g.fillRect(hx - 5 * u, hy - 5 * u, 10 * u, 10 * u); g.strokeRect(hx - 5 * u, hy - 5 * u, 10 * u, 10 * u);
      }
    }
  }
  // a fitted crystal: a diamond
  if (fitted) {
    const [fx, fy] = atM(fitted.mult);
    g.fillStyle = '#fff'; g.strokeStyle = '#b00'; g.lineWidth = 2 * u;
    g.beginPath(); g.moveTo(fx, fy - 7 * u); g.lineTo(fx + 7 * u, fy); g.lineTo(fx, fy + 7 * u); g.lineTo(fx - 7 * u, fy); g.closePath(); g.fill(); g.stroke();
  }
  // the present rates
  const [px, py] = atM(S.cry.mult);
  g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 2 * u;
  g.beginPath(); g.arc(px, py, 6 * u, 0, 2 * Math.PI); g.fill(); g.stroke();
  const ratio = axisMode() === 'ratio', ref = S.cry.families[refFam()]?.label;
  $('shXLab').textContent = ratio ? `rate ${S.cry.families[mapData.x].label} / rate ${ref} →` : `${S.cry.families[mapData.x].label} rate →`;
  $('shYLab').textContent = ratio ? `rate ${S.cry.families[mapData.y].label} / rate ${ref} →` : `${S.cry.families[mapData.y].label} rate →`;
  ['0.1', '1', '10'].forEach((t, k) => { $('shMap').parentElement.querySelector('.t' + k).textContent = ratio ? t : '×' + t; });
  $('shMapHint').textContent = byE
    ? `Shading: how elongated the crystal is (pale: as wide as long; dark: up to ${eMax.toFixed(1)} × longer than wide).`
    : 'Colours: the kinds of shape below. Coloured lines: where a face appears or disappears. ' +
      (ratio ? `Axes: rate ratios to ${ref} (1 = equal rates); the cross is the model's rates. ` : 'Axes: multiples of the model\'s rates (×1 = the model). ') +
      'The dot is the present rates; click to move it. Shift-click: a growth path from the dot to there. ' +
      'The arrow is the steady-state path (a crystal grown fully at each set of rates on it); the square is where one growing crystal actually ends, since its shape lags behind the rates.' +
      (fitted ? ' The diamond: the fitted crystal.' : '');
}

function render() {
  const ok = !!S.cry, have = ok && result && result.key === cryKey();
  $('shRun').disabled = !ok;
  $('shOut').hidden = !have;
  if (!ok) return;
  fitInputs();
  // the axis menus: the families varied
  const fams = have ? result.fams : chooseFamilies(+$('shK').value);
  for (const id of ['shX', 'shY']) {
    const sel = $(id), cur = sel.value;
    sel.innerHTML = fams.map(f => `<option value="${f}">${S.cry.families[f].label}</option>`).join('');
    sel.value = fams.map(String).includes(cur) ? cur : String(fams[id === 'shX' ? 0 : Math.min(1, fams.length - 1)]);
  }
  // the reference family for ratio axes: any family not on an axis (the most important first)
  { const sel = $('shRef'), cur = sel.value, xs = [$('shX').value, $('shY').value];
    const refs = S.cry.order.filter(f => !xs.includes(String(f)));
    sel.innerHTML = refs.map(f => `<option value="${f}">${S.cry.families[f].label}</option>`).join('');
    sel.value = refs.map(String).includes(cur) ? cur : String(refs[0]);
    $('shRefRow').hidden = axisMode() !== 'ratio'; }
  if (!have) return;
  const cur = signature(S.cry.shape || shapeFor(S.cry.mult)).join(',');
  $('shSummary').textContent = `${result.kinds.filter(k => !k.mapOnly).length} kinds of shape from ${result.samples.toLocaleString()} sets of rates: ` +
    `${result.fams.map(f => S.cry.families[f].label).join(', ')} each ×0.1 to ×10; the other families as set in Faces. ` +
    ($('shCount').value === 'any' ? 'A face counts with any area.' : 'A face counts with at least 5% of the surface.');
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
for (const id of ['shX', 'shY']) $(id).onchange = () => { render(); drawMap().then(render); };
for (const id of ['shAxes', 'shRef']) $(id).onchange = () => { render(); drawMap().then(render); };
$('shLines').onchange = () => paintMap();
// counting a face by any area changes the kinds: search again with the same settings
$('shCount').onchange = () => { if (result) exploreShapes({ families: result.fams.length, samples: result.samples }).catch(err => toast(err.message, 6000)); else render(); };
$('shColour').onchange = () => paintMap();
$('shMap').onclick = e => {
  if (!mapData) return;
  const r = $('shMap').getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
  const mult = [...S.cry.mult];
  mult[mapData.x] = axisMult(mapData.x, -1 + 2 * fx, S.cry.mult); mult[mapData.y] = axisMult(mapData.y, 1 - 2 * fy, S.cry.mult);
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
  const lab = (f, u) => axisMode() === 'ratio' ? `${S.cry.families[f].label}/${S.cry.families[refFam()].label} = ${(10 ** u).toPrecision(2)}` : `${S.cry.families[f].label} ×${(10 ** u).toPrecision(2)}`;
  $('shMap').title = `${lab(mapData.x, fx)}, ${lab(mapData.y, fy)}: ` +
    (k >= 0 && result.kinds[k] ? `${result.kinds[k].label} (${mapData.elong[j * N + i].toFixed(1)}× long)` : 'no shape');
};
$('shK').onchange = () => render();
// keep in step with the crystal: a new structure or model clears the search; the dot follows the rates
export function shapesRefresh() {
  if (result && result.key !== cryKey()) { result = null; mapData = null; }
  render();
  if (result && !$('shOut').hidden) drawMap().catch(() => {});
}
// ------------------------------------------------------------ fitting a measured crystal
// The steady-state shape gives the relative rates back (Frank–Chernov; Lovette et al. 2008):
// find the rates whose Wulff shape best matches a measured crystal, given either the share of
// the surface each face family takes (families left out are taken as absent) or the crystal's
// length : width : thickness (its extents along its three main axes, longest first, as
// particle-imaging studies report them). Many rate sets can give one shape: the fit returns one.
function mainAxes(shape) {
  const P = shape.vertices, n = P.length;
  const c = P.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / n);
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of P) { const d = [p.x - c.x, p.y - c.y, p.z - c.z]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) A[i][j] += d[i] * d[j]; }
  // Jacobi rotations: eigenvectors of the symmetric 3 × 3 matrix
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 30; sweep++) {
    let off = 0; for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) off += A[i][j] ** 2;
    if (off < 1e-20) break;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) {
      if (Math.abs(A[p][q]) < 1e-30) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const cs = 1 / Math.sqrt(t * t + 1), sn = t * cs;
      for (let k = 0; k < 3; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = cs * a - sn * b; A[k][q] = sn * a + cs * b; }
      for (let k = 0; k < 3; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = cs * a - sn * b; A[q][k] = sn * a + cs * b; }
      for (let k = 0; k < 3; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = cs * a - sn * b; V[k][q] = sn * a + cs * b; }
    }
  }
  const ext = [0, 1, 2].map(k => { let lo = Infinity, hi = -Infinity; for (const p of P) { const s = p.x * V[0][k] + p.y * V[1][k] + p.z * V[2][k]; lo = Math.min(lo, s); hi = Math.max(hi, s); } return hi - lo; });
  return ext.sort((a, b) => b - a);
}
function shares(shape) {
  const tot = shape.areaByFamily.reduce((a, b) => a + b, 0) || 1;
  return shape.areaByFamily.map(a => a / tot);
}
// Nelder–Mead in the log10 multipliers (kept within ±2 decades)
function nelderMead(f, x0, step = 0.3, iters = 300) {
  const n = x0.length, clamp = x => x.map(v => Math.max(-2, Math.min(2, v)));
  let pts = [clamp(x0)];
  for (let i = 0; i < n; i++) { const x = [...x0]; x[i] += step; pts.push(clamp(x)); }
  let vals = pts.map(f);
  for (let it = 0; it < iters; it++) {
    const idx = vals.map((v, i) => i).sort((a, b) => vals[a] - vals[b]);
    pts = idx.map(i => pts[i]); vals = idx.map(i => vals[i]);
    if (vals[n] - vals[0] < 1e-9) break;
    const c = Array(n).fill(0); for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) c[k] += pts[i][k] / n;
    const along = t => clamp(c.map((ck, k) => ck + t * (pts[n][k] - ck)));
    const xr = along(-1), fr = f(xr);
    if (fr < vals[0]) { const xe = along(-2), fe = f(xe); [pts[n], vals[n]] = fe < fr ? [xe, fe] : [xr, fr]; }
    else if (fr < vals[n - 1]) { pts[n] = xr; vals[n] = fr; }
    else {
      const xc = along(0.5), fc = f(xc);
      if (fc < vals[n]) { pts[n] = xc; vals[n] = fc; }
      else for (let i = 1; i <= n; i++) { pts[i] = clamp(pts[i].map((v, k) => pts[0][k] + 0.5 * (v - pts[0][k]))); vals[i] = f(pts[i]); }
    }
  }
  const b = vals.indexOf(Math.min(...vals));
  return { x: pts[b], err: vals[b] };
}
// target: { areas: {label: percent} } or { dims: [L, W, T] }
export function fitCrystal(target) {
  if (!S.cry) throw new Error('no crystal: open a CIF or a tiling first');
  const famOf = lab => { const i = S.cry.families.findIndex(f => f.label === lab || f.hkl.join('') === String(lab).replace(/[{}]/g, '')); if (i < 0) throw new Error(`no face family ${lab}; this crystal has ${S.cry.families.map(f => f.label).join(', ')}`); return i; };
  let objective, vary, want;
  if (target.areas) {
    const given = Object.entries(target.areas).map(([l, p]) => [famOf(l), Math.max(0, +p || 0)]);
    const tot = given.reduce((a, [, p]) => a + p, 0); if (!(tot > 0)) throw new Error('fit: give at least one face family a share above 0');
    want = S.cry.families.map(() => 0); for (const [i, p] of given) want[i] = p / tot;
    vary = [...new Set([...given.map(([i]) => i), ...S.cry.order.slice(0, 6)])];
    objective = sh => shares(sh).reduce((a, x, i) => a + (x - want[i]) ** 2, 0);
  } else if (target.dims) {
    const d = target.dims.map(Number).filter(x => x > 0).sort((a, b) => b - a);
    if (d.length !== 3) throw new Error('fit: give dims as three positive numbers [length, width, thickness]');
    want = d;
    vary = S.cry.order.slice(0, Math.min(6, S.cry.families.length));
    objective = sh => { const e = mainAxes(sh); return Math.log(e[1] / e[0] / (d[1] / d[0])) ** 2 + Math.log(e[2] / e[1] / (d[2] / d[1])) ** 2; };
  } else throw new Error('fit: give areas ({"{100}": 60, ...}) or dims ([length, width, thickness])');
  const multOf = x => { const m = [...S.cry.mult]; vary.forEach((f, k) => { m[f] = Math.pow(10, x[k]); }); return m; };
  const f = x => { let sh; try { sh = shapeFor(multOf(x)); } catch { return 1e9; } return objective(sh) + 1e-4 * x.reduce((a, v) => a + v * v, 0); };
  // several starts: the present rates, the model's, and the kinds found by the search
  const starts = [vary.map(i => Math.log10(S.cry.mult[i])), vary.map(() => 0)];
  if (result) for (const k of result.kinds.slice(0, 6)) starts.push(vary.map(i => Math.log10(k.mult[i])));
  let best = null;
  for (const x0 of starts) { const r = nelderMead(f, x0); if (!best || r.err < best.err) best = r; }
  const mult = multOf(best.x), shape = shapeFor(mult);
  fitted = { mult, err: best.err };
  S.cry.mult = [...mult]; $('families').dataset.key = '';
  drawCrystal(); if (!v.lock) v.fitTight();
  if (result) drawMap().then(render); else render();
  const sh = shares(shape), ax = mainAxes(shape);
  return { rates: Object.fromEntries(S.cry.families.map((fm, i) => [fm.label, +mult[i].toPrecision(3)]).filter(([, m]) => m !== 1)),
    areas: Object.fromEntries(S.cry.families.map((fm, i) => [fm.label, +(100 * sh[i]).toFixed(1)]).filter(([, a]) => a > 0)),
    dims: ax.map(x => +(x / ax[0]).toFixed(3)), error: +Math.sqrt(best.err).toFixed(4),
    ...(Math.sqrt(best.err) > 0.15 ? { note: target.dims && isCubic()
      ? 'no rates give this shape: a cubic crystal\'s face families make it as long as it is wide whatever their rates'
      : 'no rates of these face families give this shape closely; this is the nearest' } : {}) };
}
// every face family's members point along the cube's axes and diagonals equally: a cubic crystal
const isCubic = () => { const c = S.cry.cell, L = c.map(r => Math.hypot(...r)); const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  return Math.abs(L[0] - L[1]) < 1e-3 * L[0] && Math.abs(L[0] - L[2]) < 1e-3 * L[0] && Math.abs(dot(c[0], c[1])) + Math.abs(dot(c[0], c[2])) + Math.abs(dot(c[1], c[2])) < 1e-3 * L[0] * L[0]; };
function fitInputs() {
  if (!S.cry) { $('shFitIn').innerHTML = ''; return; }
  const by = $('shFitBy').value, box = $('shFitIn');
  if (box.dataset.k === by + '|' + cryKey()) return;
  box.dataset.k = by + '|' + cryKey();
  box.innerHTML = by === 'areas'
    ? S.cry.order.slice(0, 6).map(i => `<label class="field"><span>${S.cry.families[i].label} %</span><input type="number" min="0" max="100" step="1" data-f="${S.cry.families[i].label}" placeholder="absent"></label>`).join('')
    : ['length', 'width', 'thickness'].map(k => `<label class="field"><span>${k}</span><input type="number" min="0" step="any" data-d="${k}"></label>`).join('');
}
$('shFitBy').onchange = () => fitInputs();
$('shFit').onclick = () => {
  try {
    const by = $('shFitBy').value, box = $('shFitIn');
    const t = by === 'areas'
      ? { areas: Object.fromEntries([...box.querySelectorAll('input')].filter(i => i.value !== '').map(i => [i.dataset.f, +i.value])) }
      : { dims: [...box.querySelectorAll('input')].map(i => +i.value) };
    const r = fitCrystal(t);
    $('shFitOut').textContent = (by === 'areas' ? `Fitted: ${Object.entries(r.areas).map(([l, a]) => `${l} ${a}%`).join(', ')}` : `Fitted: ${r.dims.map(x => x.toFixed(2)).join(' : ')}`) +
      ` (misfit ${r.error}${r.note ? '; ' + r.note : ''}). Rates: ${Object.entries(r.rates).map(([l, m]) => `${l} ×${m}`).join(', ') || 'as the model'}. Other rates give the same shape too; this is one of them.`;
  } catch (err) { toast(err.message, 6000); }
};
document.addEventListener('mof:crystal', () => fitInputs());

// for the API: the kinds found, without the pictures
export const apiShapes = async (o = {}) => {
  if (o.count) $('shCount').value = o.count;
  if (o.axes) $('shAxes').value = o.axes;
  const list = await exploreShapes({ families: o.families ?? 5, samples: o.samples ?? 2000 });
  if (o.reference) {
    const i = S.cry.families.findIndex(f => f.label === o.reference || f.hkl.join('') === String(o.reference).replace(/[{}]/g, ''));
    if (i < 0 || ![...$('shRef').options].some(op => +op.value === i)) throw new Error(`shapes(): reference ${o.reference} is not one of ${[...$('shRef').options].map(op => op.textContent).join(', ')}`);
    $('shRef').value = i; await drawMap(); render();
  }
  if (o.use != null) { const k = list[o.use]; if (!k) throw new Error(`shapes(): no kind ${o.use}; found ${list.length}`); useRates(k.mult); }
  return { varied: result.fams.map(f => S.cry.families[f].label), samples: result.samples,
    kinds: list.map(k => ({ families: k.sig.map(f => S.cry.families[f].label), share: +k.share.toFixed(4), habit: k.habit,
      elongation: +k.elongation[1].toFixed(2), rates: Object.fromEntries(S.cry.families.map((f, i) => [f.label, +k.mult[i].toPrecision(3)]).filter(([, m]) => m !== 1)) })) };
};
// the crystal changed (rates, model, structure): the map's dot moves, a new crystal clears the
// search. Only while the Shapes panel is open: the map is recomputed when the other rates change
document.addEventListener('mof:crystal', () => { if ($('shRun').offsetParent) shapesRefresh(); else render(); });
document.querySelector('.step[data-step=shapes]').addEventListener('click', () => requestAnimationFrame(() => shapesRefresh()));
