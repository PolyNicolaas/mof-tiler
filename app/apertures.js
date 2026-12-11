// Apertures: the windows between neighbouring cages of a natural tiling, and how wide they are.
// Every face shared by two tiles is a window. In the face's plane, inside its ring:
//  - d: the widest circle that clears the atoms' van der Waals surfaces (the same surfaces as
//    the pores, pores.js), the crystallographic window size usually quoted; a pore-limiting
//    diameter for a path straight through the window;
//  - outline: the free opening around that circle's centre, out to the first atom surface along
//    each direction, and its area; long and short are the widest and narrowest spans of the
//    opening a 1 A probe sweeps (cusps narrower than that do not count).
// No flexibility, no probe radius: a window narrower than a guest can still let it through when
// the linkers swing (ZIF-8's 3.4 A six-ring windows admit larger molecules).
import { vdwRadius } from './pores.js';
import { PointIndex } from './pointIndex.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const norm = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => mul(a, 1 / (norm(a) || 1));

function inv3(m) {
  const [a, b, c] = m, det = dot(a, cross(b, c));
  const r0 = cross(b, c), r1 = cross(c, a), r2 = cross(a, b);
  // inverse of the matrix whose ROWS are a, b, c: columns r0, r1, r2 over det
  return [[r0[0] / det, r1[0] / det, r2[0] / det], [r0[1] / det, r1[1] / det, r2[1] / det], [r0[2] / det, r1[2] / det, r2[2] / det]];
}
const mv = (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];

// tiling: {cell: rows a, b, c (A), tiles: [{type, center, faces: [[[x,y,z], ...], ...]}], types: [{symbol}]}
// st: Structure-like {cell: columns a, b, c (cart = M . frac), atoms: [{el, frac}]}, in the same frame
// returns {windows: [{key, ring, types: [i, j], center, normal, radius (ring), point, d, tile, face,
//                    edgeSpan, acrossSpan, acrossShort, pucker, plane}],
//          kinds: [{ring, types: [i, j], between, d, dMin, dMax, count, edgeSpan, acrossSpan, acrossShort, pucker, planes}]}
const RAYS = 120;
export const PROBE = 0.5;   // A: the widths ignore cusps narrower than 1 A
export function findApertures(tiling, st, { step = 0.25 } = {}) {
  const A = tiling.cell, Ainv = inv3(A.map(r => [...r]).map((_, i, R) => [R[0][i], R[1][i], R[2][i]]));   // frac = Ainv . cart
  const fracOf = x => mv(Ainv, x);
  const cartOf = f => add(add(mul(A[0], f[0]), mul(A[1], f[1])), mul(A[2], f[2]));
  const M = st.cell, atoms = st.atoms.map(a => ({ x: mv(M, a.frac), r: vdwRadius(a.el) }));
  // faces by centroid modulo the lattice, found again within a tolerance (a face's centroid
  // from its two tiles differs in the last digits)
  const periodic = periodicIndex(fracOf);
  const faces = [];
  tiling.tiles.forEach((t, ti) => t.faces.forEach((f, fi) => {
    const c = mul(f.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / f.length);
    const k = periodic.find(c);
    const id = k ?? periodic.add(c, { owners: [] });
    periodic.value(id).owners.push(ti);
    faces.push({ ti, fi, f, c, id });
  }));
  const seen = new Set(), windows = [];
  for (const { ti, fi, f, c, id } of faces) {
    if (seen.has(id)) continue; seen.add(id);
    const own = periodic.value(id).owners, types = own.map(i => tiling.tiles[i].type).sort((x, y) => x - y);
    if (types.length === 1) types.push(types[0]);
    // the face's plane (Newell normal) and an in-plane basis
    let n = [0, 0, 0];
    for (let i = 0; i < f.length; i++) { const p = f[i], q = f[(i + 1) % f.length]; n = add(n, [(p[1] - q[1]) * (p[2] + q[2]), (p[2] - q[2]) * (p[0] + q[0]), (p[0] - q[0]) * (p[1] + q[1])]); }
    n = unit(n);
    // u in the plane: a puckered ring's first node lies off the plane, and without the
    // projection the slice would tilt with it (copies of one window measured differently)
    const d0 = sub(f[0], c), u = unit(sub(d0, mul(n, dot(d0, n)))), w = cross(n, u);
    const poly = f.map(p => { const d = sub(p, c); return [dot(d, u), dot(d, w)]; });
    const ringR = Math.max(...poly.map(p => Math.hypot(p[0], p[1])));
    // atoms (periodic images) near the face
    const reach = ringR + 3.5, near = [];
    for (const a of atoms) {
      const df = fracOf(sub(a.x, c)).map(x => x - Math.round(x));
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let l = -1; l <= 1; l++) {
        const x = add(c, cartOf([df[0] + i, df[1] + j, df[2] + l]));
        if (norm(sub(x, c)) <= reach + a.r) near.push([x[0], x[1], x[2], a.r]);
      }
    }
    const clear = (s, t) => {
      const p = add(c, add(mul(u, s), mul(w, t)));
      let best = Infinity;
      for (const q of near) { const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) - q[3]; if (d < best) best = d; }
      return best;
    };
    const inside = (s, t) => {
      let inn = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > t) !== (yj > t) && s < (xj - xi) * (t - yi) / (yj - yi) + xi) inn = !inn;
      }
      return inn;
    };
    // grid over the ring, then a pattern search from the best point
    let bs = 0, bt = 0, bv = clear(0, 0);
    for (let s = -ringR; s <= ringR; s += step) for (let t = -ringR; t <= ringR; t += step) {
      if (!inside(s, t)) continue;
      const val = clear(s, t); if (val > bv) { bv = val; bs = s; bt = t; }
    }
    for (let h = step / 2; h > 0.004; h /= 2) {
      let moved = true;
      while (moved) {
        moved = false;
        for (const [ds, dt] of [[h, 0], [-h, 0], [0, h], [0, -h], [h, h], [-h, -h], [h, -h], [-h, h]]) {
          const s = bs + ds, t = bt + dt;
          if (!inside(s, t)) continue;
          const val = clear(s, t); if (val > bv + 1e-9) { bv = val; bs = s; bt = t; moved = true; }
        }
      }
    }
    // the free opening: from the best point, along rays in the face's plane, out to where the
    // first atom surface (or the ring) is met; a star-shaped outline around the bottleneck
    // the free opening: from the best point, along rays in the face's plane, out to where the
    // first atom surface (or the ring) is met; a star-shaped outline around the bottleneck. Its
    // cusps run to points where atom surfaces meet, so the widths are measured on the opening a
    // probe of radius PROBE sweeps (centres where it fits, widened by PROBE): cusps narrower
    // than the probe do not count.
    const trace = lim => {
      const pts = [];
      if (bv <= lim) return pts;
      for (let a = 0; a < RAYS; a++) {
        const th = 2 * Math.PI * a / RAYS, cs = Math.cos(th), sn = Math.sin(th);
        const ok = r => inside(bs + r * cs, bt + r * sn) && clear(bs + r * cs, bt + r * sn) > lim;
        let lo = 0, hi = step;
        while (ok(hi) && hi < 2 * ringR) { lo = hi; hi += step; }
        for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; }
        pts.push([bs + lo * cs, bt + lo * sn]);
      }
      return pts;
    };
    const outline2 = trace(0), swept = trace(PROBE);
    let area = 0;
    for (let i = 0; i < outline2.length; i++) { const [x1, y1] = outline2[i], [x2, y2] = outline2[(i + 1) % outline2.length]; area += (x1 * y2 - x2 * y1) / 2; }
    // Feret widths of the probe's centres, plus the probe's diameter
    let long = 0, short = Infinity;
    for (let a = 0; a < 180 && swept.length; a += 2) {
      const cs = Math.cos(a * Math.PI / 180), sn = Math.sin(a * Math.PI / 180);
      let mn = Infinity, mx = -Infinity;
      for (const [x, y] of swept) { const t = x * cs + y * sn; mn = Math.min(mn, t); mx = Math.max(mx, t); }
      long = Math.max(long, mx - mn + 2 * PROBE); short = Math.min(short, mx - mn + 2 * PROBE);
    }
    if (!swept.length) long = short = Math.max(0, 2 * bv);
    const to3 = ([x, y]) => add(c, add(mul(u, x), mul(w, y)));
    // the opening without its cusps: the probe's centres widened by the probe, within the
    // outline, as a radius along each ray from the bottleneck (ray a at angle 2 pi a / RAYS)
    const radii = (swept.length ? swept : outline2).map(([x, y], a) => {
      const r = Math.hypot(x - bs, y - bt), R = Math.hypot(outline2[a][0] - bs, outline2[a][1] - bt);
      return swept.length ? Math.min(R, r + PROBE) : r;
    });
    // node-to-node spans of the ring: its edges, and across it (each node to the one opposite).
    // An additive that binds two nodes across a window must span about this (Suresh et al.,
    // Chem. Eur. J. 2022, 28, e202200334: in MOF-5 the Zn4O oxo-oxo distance across a {100}
    // window is 18.30 A, and a bent dicarboxylate of matching length slows the {110} faces)
    const kRing = f.length, dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const edgeSpan = f.reduce((a, p, i) => a + dist(p, f[(i + 1) % kRing]), 0) / kRing;
    const half = Math.floor(kRing / 2), across = f.map((p, i) => dist(p, f[(i + half) % kRing]));
    const acrossSpan = Math.max(...across), acrossShort = Math.min(...across);
    // pucker: how far the ring's nodes lie off its plane (largest, A). The opening is measured
    // in that plane; in a strongly puckered ring (ZIF-1's 8-rings, about 2.7 A) the true
    // narrowest point along a path through it can lie elsewhere
    const pucker = Math.max(...f.map(p => Math.abs((p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] + (p[2] - c[2]) * n[2])));
    windows.push({ key: id, ring: f.length, types, center: c, normal: n, ringRadius: ringR, point: to3([bs, bt]), d: Math.max(0, 2 * bv),
      edgeSpan, acrossSpan, acrossShort, pucker, plane: millerOf(n, A),
      outline: outline2.map(to3),
      smooth: radii.map((rr, a) => { const th = 2 * Math.PI * a / RAYS; return to3([bs + rr * Math.cos(th), bt + rr * Math.sin(th)]); }),
      // the face's plane: u and w across it (the rays' 0 and 90 degrees), n through it
      u, w, radii,
      long, short: Math.max(short, 2 * bv), area: Math.abs(area), tile: ti, face: fi });
  }
  // kinds: same ring size, same pair of tile types, diameters within 0.3 A
  const kinds = [];
  for (const wd of windows.slice().sort((x, y) => y.d - x.d)) {
    let kd = kinds.find(K => K.ring === wd.ring && K.types[0] === wd.types[0] && K.types[1] === wd.types[1] && Math.abs(K.d - wd.d) < 0.3);
    if (!kd) kinds.push(kd = { ring: wd.ring, types: wd.types, d: wd.d, dMin: wd.d, dMax: wd.d, count: 0, sum: 0, sl: 0, ss: 0, sa: 0, se: 0, sx: 0, sxs: 0, pucker: 0, planes: new Map() });
    kd.count++; kd.sum += wd.d; kd.dMin = Math.min(kd.dMin, wd.d); kd.dMax = Math.max(kd.dMax, wd.d);
    kd.sl += wd.long; kd.ss += wd.short; kd.sa += wd.area; kd.se += wd.edgeSpan; kd.sx += wd.acrossSpan; kd.sxs += wd.acrossShort; kd.pucker = Math.max(kd.pucker, wd.pucker);
    if (wd.plane) kd.planes.set(wd.plane, (kd.planes.get(wd.plane) || 0) + 1);
  }
  for (const K of kinds) {
    K.d = K.sum / K.count; K.long = K.sl / K.count; K.short = K.ss / K.count; K.area = K.sa / K.count;
    K.edgeSpan = K.se / K.count; K.acrossSpan = K.sx / K.count; K.acrossShort = K.sxs / K.count;
    K.planes = [...K.planes].sort((a, b) => b[1] - a[1]).map(([p]) => p);
    for (const x of ['sum', 'sl', 'ss', 'sa', 'se', 'sx', 'sxs']) delete K[x]; K.between = K.types.map(i => tiling.types?.[i]?.symbol ?? `tile ${i}`); }
  windows.forEach(wd => (wd.kind = kinds.findIndex(K => K.ring === wd.ring && K.types[0] === wd.types[0] && K.types[1] === wd.types[1] && wd.d >= K.dMin - 1e-9 && wd.d <= K.dMax + 1e-9)));
  const byId = new Map(windows.map(w => [w.key, w]));
  // the window of a face, from any copy of it (its centroid, Cartesian), or undefined
  const windowAt = c => { const id = periodic.find(c); return id == null ? undefined : byId.get(id); };
  return { windows, kinds, windowAt };
}

// the window's plane, when its normal is a lattice plane of small index: '(h k l)' with
// indices up to 4 (first non-zero one positive), or null. The normal n of the plane (hkl) is parallel to
// h a* + k b* + l c*, so (h, k, l) is parallel to (a.n, b.n, c.n).
function millerOf(n, A) {
  const v = A.map(r => r[0] * n[0] + r[1] * n[1] + r[2] * n[2]);
  const m = Math.max(...v.map(Math.abs)); if (!(m > 0)) return null;
  for (let s = 1; s <= 4; s++) {
    const h = v.map(x => (x / m) * s), r = h.map(Math.round);
    if (h.every((x, i) => Math.abs(x - r[i]) < 0.04)) {
      const g = r.reduce((a, b) => gcd(a, Math.abs(b)), 0) || 1, sg = Math.sign(r.find(x => x !== 0)) || 1;
      return `(${r.map(x => (sg * x) / g).join(' ')})`;
    }
  }
  return null;
}
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

// points modulo the lattice: add(cart, value) -> id, find(cart) -> id or null, value(id)
function periodicIndex(fracOf) {
  const idx = new PointIndex(0.002, 0.0004), values = [];
  const wrap = f => f.map(x => x - Math.floor(x));
  // a point near a cell face may wrap to either side: try both
  const variants = g => {
    let out = [g];
    for (let d = 0; d < 3; d++) {
      if (g[d] < 0.001) out = out.concat(out.map(v => v.map((x, e) => (e === d ? x + 1 : x))));
      else if (g[d] > 0.999) out = out.concat(out.map(v => v.map((x, e) => (e === d ? x - 1 : x))));
    }
    return out;
  };
  return {
    add(c, value) { const id = values.length; values.push(value); idx.add(wrap(fracOf(c)), id); return id; },
    find(c) { for (const v of variants(wrap(fracOf(c)))) { const r = idx.first(v); if (r != null) return r; } return null; },
    value: id => values[id],
  };
}
