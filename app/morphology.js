// Crystal morphology from a periodic structure: growth-face families, their default
// growth rates, and the crystal shape (Wulff construction) for any set of rates.
//
// Rates. The distance of each face from the crystal centre is proportional to its
// growth rate (Wulff, Gibbs-Curie). Two default models:
//   'bfdh' - Bravais-Friedel-Donnay-Harker: rate proportional to 1/d_hkl, using the
//            effective spacing that respects the space group's systematic absences
//            (Donnay & Harker, Am. Mineral. 1937, 22, 446).
//   'net'  - attachment-energy proxy in the spirit of Hartman & Perdok (Acta Cryst.
//            1955, 8, 49): the framework links a new growth slice (one d thick) forms
//            with the crystal, per unit-cell content = links cut per area by the
//            best-placed plane x (V / d). Rate proportional to it.
// The user then scales each family's rate (a modulator or capping agent slows a face).
//
// Symmetry is found from the structure itself: lattice rotations that preserve the
// metric, kept if they map the given points (net vertices or atoms) onto themselves
// with some translation. This gives the operations of the space group (up to the
// precision of the coordinates), which fix the face families and the absences.

import * as THREE from './vendor/three.module.js';
import { ConvexHull } from './vendor/ConvexHull.js';

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const matVec = (M, v) => [dot3(M[0], v), dot3(M[1], v), dot3(M[2], v)];
const vecMat = (v, M) => [0, 1, 2].map(j => v[0] * M[0][j] + v[1] * M[1][j] + v[2] * M[2][j]);
const transpose = M => [0, 1, 2].map(i => [0, 1, 2].map(j => M[j][i]));
const gcd = (a, b) => (b === 0 ? Math.abs(a) : gcd(b, a % b));
const frac = x => x - Math.floor(x);
const wrap = x => { const f = frac(x); return f > 1 - 1e-6 ? 0 : f; };

// cell: rows are the lattice vectors a, b, c in Cartesian coordinates (Angstrom)
export function metric(cell) {
  return [0, 1, 2].map(i => [0, 1, 2].map(j => dot3(cell[i], cell[j])));
}

function inverse3(M) {
  const [a, b, c] = M[0], [d, e, f] = M[1], [g, h, i] = M[2];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
          [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
          [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
}

// Rotations (integer matrices acting on fractional coordinates, x' = R x) that keep the
// lattice metric: the lattice's holohedry.
export function latticeRotations(cell, tol = 2e-3) {
  const G = metric(cell);
  const scale = Math.max(G[0][0], G[1][1], G[2][2]);
  const out = [];
  const vals = [-1, 0, 1];
  // columns of R are images of the basis vectors: choose each from short lattice vectors
  const cands = [];
  for (const x of vals) for (const y of vals) for (const z of vals) if (x || y || z) cands.push([x, y, z]);
  const len2 = v => dot3(v, matVec(G, v));
  for (const c0 of cands) {
    if (Math.abs(len2(c0) - G[0][0]) > tol * scale) continue;
    for (const c1 of cands) {
      if (Math.abs(len2(c1) - G[1][1]) > tol * scale) continue;
      if (Math.abs(dot3(c0, matVec(G, c1)) - G[0][1]) > tol * scale) continue;
      for (const c2 of cands) {
        if (Math.abs(len2(c2) - G[2][2]) > tol * scale) continue;
        if (Math.abs(dot3(c0, matVec(G, c2)) - G[0][2]) > tol * scale) continue;
        if (Math.abs(dot3(c1, matVec(G, c2)) - G[1][2]) > tol * scale) continue;
        const R = [[c0[0], c1[0], c2[0]], [c0[1], c1[1], c2[1]], [c0[2], c1[2], c2[2]]];
        const det = R[0][0] * (R[1][1] * R[2][2] - R[1][2] * R[2][1]) - R[0][1] * (R[1][0] * R[2][2] - R[1][2] * R[2][0]) + R[0][2] * (R[1][0] * R[2][1] - R[1][1] * R[2][0]);
        if (Math.abs(det) === 1) out.push(R);
      }
    }
  }
  return out;
}

// Space-group operations {R, t} that map the points (fractional, with optional types)
// onto themselves. tolA: tolerance in Angstrom.
export function spaceOperations(cell, points, types = null, tolA = 0.35) {
  const n = points.length;
  const Rs = latticeRotations(cell);
  const L = transpose(cell);                       // fractional -> Cartesian: L x
  const tolF = tolA / Math.min(...cell.map(v => Math.hypot(...v)));
  const g = Math.max(4, Math.floor(1 / (2 * tolF)));          // hash grid cells per axis
  const key = p => p.map(x => Math.floor(wrap(x) * g) % g);
  const grid = new Map();
  points.forEach((p, i) => {
    const k = key(p).join(',');
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  });
  const near = (p, type) => {
    const k = key(p);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const kk = [(k[0] + dx + g) % g, (k[1] + dy + g) % g, (k[2] + dz + g) % g].join(',');
      for (const j of grid.get(kk) || []) {
        if (types && types[j] !== type) continue;
        const d = [0, 1, 2].map(a => { let x = p[a] - points[j][a]; return x - Math.round(x); });
        const c = matVec(L, d);
        if (dot3(c, c) < tolA * tolA) return true;
      }
    }
    return false;
  };
  // test points: a spread-out sample first (cheap rejection), then all
  const order = [...Array(n).keys()];
  const sample = order.filter((_, i) => i % Math.max(1, Math.floor(n / 24)) === 0);
  const ops = [];
  const p0 = points[0], t0 = types ? types[0] : null;
  for (const R of Rs) {
    const Rp0 = matVec(R, p0);
    const tried = new Set();
    for (let j = 0; j < n; j++) {
      if (types && types[j] !== t0) continue;
      const t = [0, 1, 2].map(a => wrap(points[j][a] - Rp0[a]));
      const tk = t.map(x => Math.round(x * 200)).join(',');
      if (tried.has(tk)) continue;
      tried.add(tk);
      const maps = idx => idx.every(i => near(matVec(R, points[i]).map((x, a) => x + t[a]), types ? types[i] : null));
      // keep every translation (centring, screws, glides), not just the first
      if (maps(sample) && maps(order)) ops.push({ R, t });
    }
  }
  return ops;
}

// Is reflection h (row vector of integers) systematically absent?
export function absent(h, ops) {
  for (const { R, t } of ops) {
    const hR = vecMat(h, R);
    if (hR[0] === h[0] && hR[1] === h[1] && hR[2] === h[2]) {
      const ph = dot3(h, t);
      if (Math.abs(ph - Math.round(ph)) > 1e-3) return true;
    }
  }
  return false;
}

// d-spacing of (hkl), reciprocal metric G* = G^-1
export function dSpacing(h, cell) {
  const Gs = inverse3(metric(cell));
  return 1 / Math.sqrt(dot3(h, matVec(Gs, h)));
}

// Cartesian unit normal of plane (hkl): reciprocal vector h . (L^-1)
export function planeNormal(h, cell) {
  const Li = inverse3(transpose(cell));          // Cartesian -> fractional
  const n = vecMat(h, Li);                         // h . L^-1  (row)
  const m = Math.hypot(...n);
  return n.map(x => x / m);
}

// Links (fractional segments [a, b, weight]) cut per unit area by the best-placed plane
// h.x = z. Weak contacts (pi-stacking of 2D layers) enter with a small weight.
export function cutDensity(h, cell, segments, steps = 240) {
  const V = Math.abs(dot3(cell[0], [cell[1][1] * cell[2][2] - cell[1][2] * cell[2][1],
    cell[1][2] * cell[2][0] - cell[1][0] * cell[2][2], cell[1][0] * cell[2][1] - cell[1][1] * cell[2][0]]));
  const area = V * Math.sqrt(dot3(h, matVec(inverse3(metric(cell)), h)));   // V / d
  const counts = new Array(steps).fill(0);
  for (const [a, b, wgt = 1] of segments) {
    let za = dot3(h, a), zb = dot3(h, b);
    if (za > zb) [za, zb] = [zb, za];
    // the segment crosses every plane h.x = z + integer with za < z < zb
    for (let s = 0; s < steps; s++) {
      const z = (s + 0.5) / steps;
      counts[s] += wgt * Math.max(0, Math.floor(zb - z) - Math.ceil(za - z) + 1);
    }
  }
  return Math.min(...counts) / area;
}

// Face families up to index `maxIndex`, with BFDH and net-cut rates.
// points/types: fractional positions for symmetry (e.g. net vertices);
// segments: [[fracA, fracB], ...] framework links (optional, for the 'net' model).
export function faceFamilies(cell, { points, types = null, segments = null, ops = null, maxIndex = 3 } = {}) {
  ops = ops || spaceOperations(cell, points, types);
  const rots = ops.map(o => o.R);
  const seen = new Set();
  const fams = [];
  const hkey = h => h.join(',');
  for (let a = -maxIndex; a <= maxIndex; a++) for (let b = -maxIndex; b <= maxIndex; b++) for (let c = -maxIndex; c <= maxIndex; c++) {
    if (!a && !b && !c) continue;
    if (gcd(gcd(a, b), c) !== 1) continue;
    const h = [a, b, c];
    if (seen.has(hkey(h))) continue;
    // orbit under the point group and inversion (Friedel)
    const orbit = new Map();
    for (const R of rots) for (const s of [1, -1]) {
      const g = vecMat(h, R).map(x => s * x);
      orbit.set(hkey(g), g);
    }
    for (const k of orbit.keys()) seen.add(k);
    // effective spacing: first multiple that is not absent
    let n = 1;
    while (n < 12 && absent(h.map(x => n * x), ops)) n++;
    const d = dSpacing(h, cell) / n;
    const members = [...orbit.values()];
    const rep = members.reduce((best, g) => (cmpRep(g, best) > 0 ? g : best));
    fams.push({ hkl: rep, members, n, d, label: label(rep) });
  }
  if (segments && segments.length)
    for (const f of fams) f.cuts = cutDensity(f.hkl.map(x => f.n * x), cell, segments);
  fams.sort((x, y) => y.d - x.d);
  return { ops, families: fams };
}

const cmpRep = (g, h) => {
  // prefer non-negative indices, then larger first index, etc. ({111} over {-1-1-1})
  const neg = v => v.filter(x => x < 0).length;
  if (neg(g) !== neg(h)) return neg(h) - neg(g);
  for (let i = 0; i < 3; i++) if (g[i] !== h[i]) return g[i] - h[i];
  return 0;
};
const label = h => '{' + h.map(x => (x < 0 ? String(-x) + '\u0305' : String(x))).join('') + '}';

// Default rates for a model, normalised so the slowest face has rate 1.
export function defaultRates(families, model = 'bfdh') {
  // 'net': attachment energy per unit-cell content = links cut per area x area per cell
  // (V / d), so the rate goes as cuts / d (thin high-index slices bind to the crystal
  // with many links per formula unit and grow fast)
  const raw = families.map(f => (model === 'net' && f.cuts != null ? Math.max(f.cuts, 1e-12) / f.d : 1 / f.d));
  const m = Math.min(...raw);
  return raw.map(r => r / m);
}

// Wulff shape: intersection of half-spaces n.x <= dist over all members of the given
// families. dists[i] is the distance for family i (Infinity: family not used).
// Returns { vertices: [Vector3], faces: [{family, hkl, polygon: [Vector3], area}],
//           areaByFamily: [..] } in the same length units as dists.
export function wulffShape(families, cell, dists) {
  const planes = [];
  families.forEach((f, i) => {
    if (!isFinite(dists[i]) || dists[i] <= 0) return;
    for (const h of f.members) planes.push({ family: i, hkl: h, n: new THREE.Vector3(...planeNormal(h, cell)), d: dists[i] });
  });
  // dual points: n / d. Planes that bound the shape are vertices of their convex hull;
  // each hull face (m.p = c) is a vertex of the shape at m / c.
  const pts = planes.map(p => p.n.clone().multiplyScalar(1 / p.d));
  const hull = new ConvexHull().setFromPoints(pts);
  const verts = [];
  for (const face of hull.faces) {
    const m = face.normal, c = face.constant;           // plane: m.p = constant
    if (c <= 1e-12) continue;
    verts.push(m.clone().multiplyScalar(1 / c));
  }
  // de-duplicate vertices
  const scale = Math.max(...dists.filter(isFinite));
  const uniq = [];
  for (const v of verts) if (!uniq.some(u => u.distanceTo(v) < 1e-6 * scale)) uniq.push(v);
  const faces = [];
  const areaByFamily = families.map(() => 0);
  for (const p of planes) {
    const on = uniq.filter(v => Math.abs(v.dot(p.n) - p.d) < 1e-5 * scale);
    if (on.length < 3) continue;
    const c = on.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / on.length);
    const u = on[0].clone().sub(c).normalize(), w = p.n.clone().cross(u);
    on.sort((a, b) => Math.atan2(a.clone().sub(c).dot(w), a.clone().sub(c).dot(u)) - Math.atan2(b.clone().sub(c).dot(w), b.clone().sub(c).dot(u)));
    let area = 0;
    for (let k = 0; k < on.length; k++) area += on[k].clone().sub(c).cross(on[(k + 1) % on.length].clone().sub(c)).dot(p.n) / 2;
    faces.push({ family: p.family, hkl: p.hkl, polygon: on, area, normal: p.n });
    areaByFamily[p.family] += area;
  }
  return { vertices: uniq, faces, areaByFamily };
}
