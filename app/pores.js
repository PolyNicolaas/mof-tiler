// Pores: the largest empty spheres that fit between the atoms (van der Waals surfaces), found
// as local maxima of the distance to the nearest atom surface on a grid over the unit cell.
// 2 x the radius of the largest one is the "largest included sphere" (Di) commonly quoted for
// MOF pores (e.g. by Zeo++, Willems et al. 2012). Maxima found on the grid are refined off it,
// so sizes are set by the radii used, not the grid (pores the same by symmetry match).

// van der Waals radii (A): Bondi (1964) for main-group elements; metals, which sit inside
// their coordination shells and barely touch pores, get 2.0 A unless listed.
const VDW = { H: 1.2, He: 1.4, B: 1.92, C: 1.7, N: 1.55, O: 1.52, F: 1.47, Si: 2.1, P: 1.8, S: 1.8, Cl: 1.75, Se: 1.9, Br: 1.85, I: 1.98,
  Li: 1.82, Na: 2.27, K: 2.75, Mg: 1.73, Ni: 1.63, Cu: 1.4, Zn: 1.39, Ga: 1.87, Cd: 1.58, In: 1.93, Sn: 2.17, Ag: 1.72, Pd: 1.63, Pt: 1.75, Au: 1.66, Hg: 1.55 };
export const vdwRadius = el => VDW[el] ?? 2.0;

// st: Structure (cell columns are a, b, c; atoms with frac and el).
// o: {spacing (A), maxGrid (points per axis), probe (smallest radius kept, A), maxRadius}
// returns [{frac:[x,y,z], r}] largest first, one per pore (symmetry copies included).
export function findPores(st, { spacing = 0.5, maxGrid = 72, probe = 1.2, maxRadius = null } = {}, progress = () => {}) {
  const M = st.cell;                                  // cart = M . frac
  const col = k => [M[0][k], M[1][k], M[2][k]];
  const A = [col(0), col(1), col(2)];
  const len = v => Math.hypot(...v), cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const V = Math.abs(A[0][0] * cross(A[1], A[2])[0] + A[0][1] * cross(A[1], A[2])[1] + A[0][2] * cross(A[1], A[2])[2]);
  const width = [V / len(cross(A[1], A[2])), V / len(cross(A[2], A[0])), V / len(cross(A[0], A[1]))];   // perpendicular widths
  const cart = f => [M[0][0] * f[0] + M[0][1] * f[1] + M[0][2] * f[2], M[1][0] * f[0] + M[1][1] * f[1] + M[1][2] * f[2], M[2][0] * f[0] + M[2][1] * f[1] + M[2][2] * f[2]];
  // atoms and their periodic images in a padded cell, far enough to bound the largest pore
  // that fits in the cell (default: 40% of the widest cell width, at least 25 A)
  if (maxRadius == null) maxRadius = Math.min(80, Math.max(25, 0.4 * Math.max(...width)));
  const reach = maxRadius + 2.5;
  const pad = width.map(w => Math.ceil(reach / w));
  const pts = [];
  for (const at of st.atoms) {
    const f0 = at.frac.map(x => x - Math.floor(x)), r = vdwRadius(at.el);
    for (let i = -pad[0]; i <= pad[0]; i++) for (let j = -pad[1]; j <= pad[1]; j++) for (let k = -pad[2]; k <= pad[2]; k++) {
      const f = [f0[0] + i, f0[1] + j, f0[2] + k];
      if (f.some((x, d) => x < -reach / width[d] || x > 1 + reach / width[d])) continue;
      const p = cart(f); pts.push(p[0], p[1], p[2], r);
    }
  }
  if (pts.length / 4 > 4e6) throw new Error('structure too large for the pore search');
  // spatial hash of the images (cubic bins)
  const B = 4.0;
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pts.length; i += 4) for (let d = 0; d < 3; d++) { lo[d] = Math.min(lo[d], pts[i + d]); hi[d] = Math.max(hi[d], pts[i + d]); }
  const nb = [0, 1, 2].map(d => Math.max(1, Math.ceil((hi[d] - lo[d]) / B) + 1));
  const bins = new Map();
  const key = (x, y, z) => (x * nb[1] + y) * nb[2] + z;
  for (let i = 0; i < pts.length; i += 4) {
    const b = [0, 1, 2].map(d => Math.floor((pts[i + d] - lo[d]) / B)), kk = key(b[0], b[1], b[2]);
    if (!bins.has(kk)) bins.set(kk, []);
    bins.get(kk).push(i);
  }
  const rmaxAtom = Math.max(...Object.values(VDW), 2.0);
  // distance from a point to the nearest vdW surface (search growing shells of bins)
  const clearance = p => {
    const b = [0, 1, 2].map(d => Math.floor((p[d] - lo[d]) / B));
    let best = Infinity;
    for (let s = 0; s <= Math.ceil((reach + rmaxAtom) / B) + 1; s++) {
      if ((s - 1) * B - rmaxAtom > best) break;
      for (let x = b[0] - s; x <= b[0] + s; x++) for (let y = b[1] - s; y <= b[1] + s; y++) for (let z = b[2] - s; z <= b[2] + s; z++) {
        if (Math.max(Math.abs(x - b[0]), Math.abs(y - b[1]), Math.abs(z - b[2])) !== s) continue;
        if (x < 0 || y < 0 || z < 0 || x >= nb[0] || y >= nb[1] || z >= nb[2]) continue;
        const list = bins.get(key(x, y, z)); if (!list) continue;
        for (const i of list) {
          const dd = Math.hypot(p[0] - pts[i], p[1] - pts[i + 1], p[2] - pts[i + 2]) - pts[i + 3];
          if (dd < best) best = dd;
        }
      }
    }
    return best;
  };
  // the distance field on a grid over the cell
  const n = [0, 1, 2].map(d => Math.min(maxGrid, Math.max(8, Math.round(len(A[d]) / spacing))));
  const field = new Float32Array(n[0] * n[1] * n[2]);
  const idx = (i, j, k) => (((i + n[0]) % n[0]) * n[1] + ((j + n[1]) % n[1])) * n[2] + ((k + n[2]) % n[2]);
  for (let i = 0; i < n[0]; i++) {
    for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) field[idx(i, j, k)] = clearance(cart([i / n[0], j / n[1], k / n[2]]));
    if (i % 8 === 0) progress(`Pores: ${Math.round(100 * i / n[0])}%`);
  }
  // local maxima above the probe radius
  const cand = [];
  for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
    const v = field[idx(i, j, k)];
    if (v < probe) continue;
    let top = true;
    for (let a = -1; a <= 1 && top; a++) for (let b = -1; b <= 1 && top; b++) for (let c = -1; c <= 1 && top; c++)
      if ((a || b || c) && field[idx(i + a, j + b, k + c)] > v) top = false;
    if (top) cand.push({ frac: [i / n[0], j / n[1], k / n[2]], r: v });
  }
  // one sphere per pore: larger spheres absorb candidates whose centres they contain (periodic)
  cand.sort((a, b) => b.r - a.r);
  const pdist = (f, g) => {
    const d = f.map((x, t) => { let u = x - g[t]; return u - Math.round(u); });
    return len(cart(d));
  };
  const first = [];
  for (const c of cand) if (!first.some(o => pdist(o.frac, c.frac) < o.r)) first.push(c);
  // refine each sphere off the grid (a pattern search on the distance to the nearest atom
  // surface), so pores that are the same by symmetry come out the same size (to ~0.02 A)
  const Minv = inv3(M), dirs = [];
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if (a || b || c) { const l = Math.hypot(a, b, c); dirs.push([a / l, b / l, c / l]); }
  for (const p of first) {
    let x = cart(p.frac), best = clearance(x);
    for (let h = 0.25; h > 0.004; h /= 2) {
      let moved = true;
      for (let it = 0; moved && it < 40; it++) {
        moved = false;
        for (const d of dirs) {
          const y = [x[0] + h * d[0], x[1] + h * d[1], x[2] + h * d[2]], val = clearance(y);
          if (val > best + 1e-6) { best = val; x = y; moved = true; }
        }
      }
    }
    p.r = best; p.frac = mv(Minv, x).map(f => f - Math.floor(f));
  }
  first.sort((a, b) => b.r - a.r);
  const out = [];
  for (const c of first) if (!out.some(o => pdist(o.frac, c.frac) < o.r)) out.push(c);
  return { pores: out, grid: n, spacing: Math.max(...n.map((m, d) => len(A[d]) / m)) };
}

function inv3(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  return [[A / det, (c * h - b * i) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, (c * d - a * f) / det], [C / det, (b * g - a * h) / det, (a * e - b * d) / det]];
}
const mv = (m, x) => [m[0][0] * x[0] + m[0][1] * x[1] + m[0][2] * x[2], m[1][0] * x[0] + m[1][1] * x[1] + m[1][2] * x[2], m[2][0] * x[0] + m[2][1] * x[1] + m[2][2] * x[2]];

// pore sizes grouped (diameters within 0.4 A count as one kind): [{d, count}]
export function poreKinds(pores) {
  const kinds = [];
  for (const p of pores) {
    const d = 2 * p.r, k = kinds.find(q => Math.abs(q.d - d) < 0.4);
    if (k) k.count++; else kinds.push({ d, count: 1 });
  }
  return kinds.sort((a, b) => b.d - a.d);
}
