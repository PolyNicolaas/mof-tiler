// The chemistry of one crystal face: a slab of the real structure cut along (hkl).
//
// The surface plane is h.x = z (fractional x, primitive Miller indices h); planes with
// the same z modulo 1 are equivalent, so z in [0, 1) runs through every termination.
// By default the termination with the lowest bond-breaking cost is used: metal-ligand
// coordination bonds cost 1, covalent bonds between non-metals 10, so the surface ends at
// the coordination bonds (as MOF crystals do) and linkers are kept whole. Bonds that cross the plane are the surface's
// broken bonds: the atoms below that lose them are the exposed (under-coordinated) sites,
// where solvent, modulators or capping agents bind.
import * as THREE from './vendor/three.module.js';
import { element } from './elements.js';
import { surface as lookSurface, LOOK } from './look.js';

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function cartOf(st) {
  const M = st.cell;           // columns are a, b, c
  return f => new THREE.Vector3(
    M[0][0] * f[0] + M[0][1] * f[1] + M[0][2] * f[2],
    M[1][0] * f[0] + M[1][1] * f[1] + M[1][2] * f[2],
    M[2][0] * f[0] + M[2][1] * f[1] + M[2][2] * f[2]);
}
function volume(st) { return Math.abs(new THREE.Matrix3().set(...st.cell.flat()).determinant()); }
// d-spacing of h for this cell
export function dOf(st, h) {
  const M = new THREE.Matrix3().set(...st.cell.flat());           // fractional -> Cartesian
  const Mi = M.clone().invert();                                   // rows: reciprocal vectors
  const e = Mi.elements;                                           // column-major
  const n = [0, 1, 2].map(k => h[0] * e[k * 3 + 0] + h[1] * e[k * 3 + 1] + h[2] * e[k * 3 + 2]);
  return { d: 1 / Math.hypot(...n), normal: new THREE.Vector3(...n).normalize() };
}

const pairName = (a, b) => [a, b].sort().join('–');
const NONMETALS = new Set(['H', 'D', 'He', 'B', 'C', 'N', 'O', 'F', 'Ne', 'Si', 'P', 'S', 'Cl', 'Ar', 'Se', 'Br', 'Kr', 'I', 'Xe', 'As', 'Te']);
export const isMetal = el => !NONMETALS.has(el);
// Cost of breaking a bond at a surface: coordination bonds (metal-ligand) are labile and
// are where MOF crystals terminate; covalent bonds inside linkers are not broken unless
// nothing else works.
// (metal-metal contacts inside a cluster node are not cut either)
export const bondCost = (a, b) => (isMetal(a) !== isMetal(b) ? 1 : 10);
// (with building units the cost is not used: only bonds between units are ever cut)

// Building units: remove metal-ligand bonds; components that contain carbon are linkers,
// metal components are nodes, and small inorganic pieces (oxo, hydroxo, aqua) join the
// metal node they are bound to. Returns per-atom unit id and the integer offset that puts
// the atom next to the rest of its unit, plus unit centroids (fractional).
// COF linkage bonds: the bonds made in the COF-forming reaction (boronate ester and
// boroxine B-O, borazine B-N, imine C=N); splitting there gives back the monomers.
// Boroxine B3O3 rings are the 3-connected nodes of boroxine COFs (COF-1, COF-102): there
// the split is at the B-C bond to each monomer, and the ring stays whole.
function isLinkage(st, i, j, d, boroxine) {
  const A = st.atoms[i].el, B = st.atoms[j].el;
  const pair = [A, B].sort().join('');
  if (pair === 'BC') return boroxine.has(A === 'B' ? i : j);
  if (pair === 'BO') return !(boroxine.has(i) || boroxine.has(j));
  if (pair === 'BN') return true;
  if (pair === 'CN' && d < 1.34) return true;               // imine C=N
  return false;
}
export function buildingUnits(st) {
  const n = st.atoms.length;
  const adj = Array.from({ length: n }, () => []);
  for (const b of st.bonds) { adj[b.i].push([b.j, b.shift, b.d]); adj[b.j].push([b.i, b.shift.map(x => -x), b.d]); }
  const metal = st.atoms.map(a => isMetal(a.el));
  const cof = !metal.some(Boolean);
  // boron atoms of boroxine rings: B whose O neighbour is bonded to another B
  const boroxine = new Set();
  if (cof) st.atoms.forEach((a, i) => {
    if (a.el !== 'B') return;
    if (adj[i].some(([o]) => st.atoms[o].el === 'O' && adj[o].some(([b2]) => b2 !== i && st.atoms[b2].el === 'B'))) boroxine.add(i);
  });
  // where to split: metal-ligand bonds (MOFs) or linkage bonds (COFs)
  const split = (a, b, d) => (cof ? isLinkage(st, a, b, d, boroxine) : metal[a] !== metal[b]);
  const unit = new Array(n).fill(-1), off = new Array(n).fill(null);
  let nu = 0;
  const flood = (start, ok) => {
    const stack = [start]; unit[start] = nu; off[start] = [0, 0, 0];
    while (stack.length) {
      const i = stack.pop();
      for (const [j, sh, d] of adj[i]) {
        if (!ok(i, j, d) || unit[j] !== -1) continue;
        unit[j] = nu; off[j] = off[i].map((x, k) => x + sh[k]); stack.push(j);
      }
    }
    nu++;
  };
  // pass 1: components without metal-ligand bonds
  for (let i = 0; i < n; i++) if (unit[i] === -1) flood(i, (a, b, d) => !split(a, b, d));
  const hasC = new Array(nu).fill(false), hasM = new Array(nu).fill(false);
  st.atoms.forEach((a, i) => { if (a.el === 'C') hasC[unit[i]] = true; if (metal[i]) hasM[unit[i]] = true; });
  // pass 2: inorganic pieces without carbon or metal join a bonded metal unit
  const merged = new Map();
  st.atoms.forEach((a, i) => {
    const u = unit[i];
    if (hasC[u] || hasM[u] || merged.has(u)) return;
    for (const [j, sh] of adj[i]) if (metal[j]) { merged.set(u, { to: unit[j], via: i, j, sh }); break; }
  });
  for (const [u, m] of merged) {
    // shift the piece so that atom 'via' sits next to its metal partner
    const delta = off[m.j].map((x, k) => x - m.sh[k] - off[m.via][k]);
    st.atoms.forEach((a, i) => { if (unit[i] === u) { unit[i] = m.to; off[i] = off[i].map((x, k) => x + delta[k]); } });
  }
  // renumber and centroids
  const ids = [...new Set(unit)], map = new Map(ids.map((u, k) => [u, k]));
  const U = ids.map(() => ({ atoms: [], c: [0, 0, 0], kind: 'linker' }));
  st.atoms.forEach((a, i) => {
    const u = map.get(unit[i]); unit[i] = u; U[u].atoms.push(i);
    const f = a.frac.map((x, k) => x + off[i][k]);
    U[u].c = U[u].c.map((x, k) => x + f[k]);
    if (metal[i]) U[u].kind = 'node';
  });
  // COFs: monomers with three or more linkages are nodes, the others linkers
  // (counted as the number of neighbouring monomer copies, not of linkage bonds: a
  // boronate ester makes two B-O bonds to the same neighbour)
  if (cof) U.forEach((u, k) => {
    const nbrs = new Set();
    for (const i of u.atoms) for (const [j, sh, d] of adj[i]) if (split(i, j, d)) {
      const t = off[i].map((x, q) => x + sh[q] - off[j][q]);
      nbrs.add(`${unit[j]}@${t}`);
    }
    u.kind = nbrs.size >= 3 ? 'node' : 'linker';
  });
  // atoms bonded to nothing (unresolved disorder, solvent) are 'loose' and left out
  U.forEach(u => { if (u.atoms.length === 1 && !adj[u.atoms[0]].length) u.kind = 'loose'; });
  U.forEach(u => (u.c = u.c.map(x => x / u.atoms.length)));
  return { unit, off, units: U, cof };
}

// Bonds cut by the plane h.x = z (per unit-cell area of the surface), by element pair.
export function cutsAt(st, h, z, skipH = true, bu = null) {
  const by = new Map(); let total = 0, cost = 0;
  // with building units, a bond is cut when the centres of its two units lie on
  // different sides of the plane (whole nodes and linkers stay together)
  const height = (i, extra) => {
    if (!bu) return dot3(h, st.atoms[i].frac.map((x, k) => x + extra[k]));
    const u = bu.units[bu.unit[i]], o = bu.off[i];
    return dot3(h, u.c.map((x, k) => x - o[k] + extra[k]));
  };
  for (const b of st.bonds) {
    const A = st.atoms[b.i], B = st.atoms[b.j];
    if (skipH && (A.el === 'H' || B.el === 'H')) continue;
    if (bu && bu.unit[b.i] === bu.unit[b.j] && dot3(b.shift.map((x, k) => x + bu.off[b.i][k] - bu.off[b.j][k]), [1, 1, 1]) === 0 &&
        b.shift.every((x, k) => x + bu.off[b.i][k] - bu.off[b.j][k] === 0)) continue;
    let sa = height(b.i, [0, 0, 0]), sb = height(b.j, b.shift);
    if (sa > sb) [sa, sb] = [sb, sa];
    const n = Math.max(0, Math.floor(sb - z) - Math.ceil(sa - z) + 1);
    if (!n) continue;
    total += n; cost += n * bondCost(A.el, B.el);
    const k = pairName(A.el, B.el);
    by.set(k, (by.get(k) || 0) + n);
  }
  return { total, cost, by };
}

// Scan terminations; returns [{z, total}] and the best z (fewest cut bonds; ties: the
// middle of the widest flat stretch, so the plane sits between atomic layers).
export function scanTerminations(st, h, steps = 400, bu = null) {
  const rows = [];
  // termination by the weighted cost (coordination bonds before covalent ones)
  for (let s = 0; s < steps; s++) { const z = (s + 0.5) / steps; const c = cutsAt(st, h, z, true, bu); rows.push({ z, total: c.cost, bonds: c.total }); }
  const m = Math.min(...rows.map(r => r.total));
  let best = null, run = 0, start = 0;
  for (let s = 0; s < 2 * steps; s++) {
    const r = rows[s % steps];
    if (r.total === m) { if (!run) start = s; run++; if (!best || run > best.run) best = { run, start }; } else run = 0;
    if (run >= steps) break;
  }
  const mid = ((best.start + (best.run - 1) / 2) % steps + 0.5) / steps;
  return { rows, best: mid, min: m };
}

// The slab: atoms within `depth` (A) below the plane and within a square of side `width`
// (A) round the plane's centre. Returns positions in a frame where the surface normal is +y.
export function buildSlab(st, h, z, { depth = 12, width = 40, showH = false, bu = null } = {}) {
  const cart = cartOf(st);
  const { d, normal } = dOf(st, h);
  // in-plane axes
  const u = new THREE.Vector3(1, 0, 0);
  if (Math.abs(u.dot(normal)) > 0.9) u.set(0, 1, 0);
  u.sub(normal.clone().multiplyScalar(u.dot(normal))).normalize();
  const w = normal.clone().cross(u);
  const P0 = normal.clone().multiplyScalar(z * d);            // a point on the plane (origin side)
  // integer translations covering the box
  const Mi = new THREE.Matrix3().set(...st.cell.flat()).invert();
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [0, 1]) {
    const p = P0.clone().add(u.clone().multiplyScalar(a * width / 2)).add(w.clone().multiplyScalar(b * width / 2)).add(normal.clone().multiplyScalar(-c * (depth + 3)));
    const f = p.clone().applyMatrix3(Mi);
    [f.x, f.y, f.z].forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); });
  }
  const R = k => [Math.floor(lo[k]) - 1, Math.ceil(hi[k]) + 1];
  const [ra, rb, rc] = [R(0), R(1), R(2)];
  const toFrame = p => { const q = p.clone().sub(P0); return new THREE.Vector3(q.dot(u), q.dot(normal), q.dot(w)); };
  const inside = q => q.y <= 1e-6 && q.y > -depth && Math.abs(q.x) <= width / 2 && Math.abs(q.z) <= width / 2;
  const atoms = [];
  const index = new Map();
  const add = (i, t) => {
    const at = st.atoms[i];
    if (!showH && at.el === 'H') return;
    const key = `${i},${t[0]},${t[1]},${t[2]}`;
    if (index.has(key)) return;
    index.set(key, atoms.length);
    atoms.push({ i, el: at.el, pos: toFrame(cart(at.frac.map((x, k) => x + t[k]))), t, cut: 0 });
  };
  // is the unit copy that holds atom i at translation t in the slab (or above it)?
  const unitDepth = (i, t) => toFrame(cart(bu.units[bu.unit[i]].c.map((x, k) => x - bu.off[i][k] + t[k])));
  if (bu) {
    // whole building units whose centre is inside the box
    bu.units.forEach(u => {
      if (u.kind === 'loose') return;
      for (let a = ra[0]; a <= ra[1]; a++) for (let b = rb[0]; b <= rb[1]; b++) for (let c = rc[0]; c <= rc[1]; c++) {
        const q = toFrame(cart([u.c[0] + a, u.c[1] + b, u.c[2] + c]));
        if (!inside(q)) continue;
        for (const i of u.atoms) add(i, [a + bu.off[i][0], b + bu.off[i][1], c + bu.off[i][2]]);
      }
    });
  } else {
    st.atoms.forEach((at, i) => {
      for (let a = ra[0]; a <= ra[1]; a++) for (let b = rb[0]; b <= rb[1]; b++) for (let c = rc[0]; c <= rc[1]; c++) {
        if (inside(toFrame(cart(at.frac.map((x, k) => x + [a, b, c][k]))))) add(i, [a, b, c]);
      }
    });
  }
  const bonds = [], stubs = [];
  // index by atom for speed
  const byAtom = new Map();
  for (const [key, ai] of index) { const i = +key.split(',')[0]; if (!byAtom.has(i)) byAtom.set(i, []); byAtom.get(i).push([key, ai]); }
  const visitFast = (i, j, shift) => {
    for (const [key, ai] of byAtom.get(i) || []) {
      const [, a, b, c] = key.split(',').map(Number);
      const t = [a + shift[0], b + shift[1], c + shift[2]];
      const kj = `${j},${t[0]},${t[1]},${t[2]}`;
      if (index.has(kj)) { bonds.push([ai, index.get(kj)]); continue; }
      if (!showH && st.atoms[j].el === 'H') continue;
      const pj = toFrame(cart([st.atoms[j].frac[0] + t[0], st.atoms[j].frac[1] + t[1], st.atoms[j].frac[2] + t[2]]));
      const above = bu ? unitDepth(j, t).y > 0 : pj.y > 0;
      if (above) { atoms[ai].cut++; stubs.push({ from: ai, to: pj, pair: pairName(st.atoms[i].el, st.atoms[j].el) }); }
    }
  };
  for (const bd of st.bonds) {
    visitFast(bd.i, bd.j, bd.shift);
    visitFast(bd.j, bd.i, bd.shift.map(x => -x));
  }
  // each internal bond was found from both ends
  const seen = new Set(); const uniq = [];
  for (const [p, q] of bonds) { const k = p < q ? `${p},${q}` : `${q},${p}`; if (!seen.has(k)) { seen.add(k); uniq.push(p < q ? [p, q] : [q, p]); } }
  // per-area chemistry of this termination, from the full periodic structure
  const area = volume(st) / d;                                   // surface cell area, A^2
  const cuts = cutsAt(st, h, z, true, bu);
  const perNm2 = [...cuts.by.entries()].map(([k, n]) => ({ pair: k, perCell: n, perNm2: n / area * 100 })).sort((a, b) => b.perNm2 - a.perNm2);
  const exposed = new Map();
  for (const at of atoms) if (at.cut) exposed.set(at.el, (exposed.get(at.el) || 0) + 1);
  return { atoms, bonds: uniq, stubs, d, area, cuts: perNm2, totalPerNm2: cuts.total / area * 100, exposed, width, depth };
}

// THREE group for a slab. o: { atomScale, bondRadius, colors: {el: hex}, plane, highlight }
export function slabGroup(slab, o = {}) {
  const g = new THREE.Group();
  const atomScale = o.atomScale ?? 0.28, br = o.bondRadius ?? 0.16;
  const colorOf = el => (o.colors && o.colors[el]) || element(el).color;
  const sphere = new THREE.SphereGeometry(1, 20, 14);
  const byEl = new Map();
  slab.atoms.forEach((a, k) => { if (!byEl.has(a.el)) byEl.set(a.el, []); byEl.get(a.el).push(k); });
  const m4 = new THREE.Matrix4();
  for (const [el, list] of byEl) {
    const mesh = new THREE.InstancedMesh(sphere, lookSurface(colorOf(el)), list.length);
    const r = atomScale * element(el).radius + 0.12;
    list.forEach((k, n) => { const p = slab.atoms[k].pos; m4.makeScale(r, r, r).setPosition(p); mesh.setMatrixAt(n, m4); });
    g.add(mesh);
  }
  // bonds: two half-cylinders coloured by their atoms
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
  const halves = new Map();
  const addHalf = (el, a, b) => { if (!halves.has(el)) halves.set(el, []); halves.get(el).push([a, b]); };
  for (const [p, q] of slab.bonds) {
    const A = slab.atoms[p], B = slab.atoms[q];
    const mid = A.pos.clone().add(B.pos).multiplyScalar(0.5);
    addHalf(A.el, A.pos, mid); addHalf(B.el, mid, B.pos);
  }
  const up = new THREE.Vector3(0, 1, 0), q4 = new THREE.Quaternion();
  const place = (mesh, n, a, b, r) => {
    const dv = b.clone().sub(a), L = dv.length();
    q4.setFromUnitVectors(up, dv.normalize());
    m4.compose(a.clone().add(b).multiplyScalar(0.5), q4, new THREE.Vector3(r, L, r));
    mesh.setMatrixAt(n, m4);
  };
  for (const [el, list] of halves) {
    const mesh = new THREE.InstancedMesh(cyl, lookSurface(colorOf(el)), list.length);
    list.forEach(([a, b], n) => place(mesh, n, a, b, br));
    g.add(mesh);
  }
  // cut bonds: red stubs up to the surface plane
  if (slab.stubs.length) {
    const mesh = new THREE.InstancedMesh(cyl, lookSurface(o.cutColor || '#d81bd8'), slab.stubs.length);
    slab.stubs.forEach((s, n) => {
      const a = slab.atoms[s.from].pos;
      const t = Math.min(1, (0 - a.y) / Math.max(1e-6, s.to.y - a.y));           // to the plane
      const b = a.clone().lerp(s.to, Math.max(0.35, t));
      place(mesh, n, a, b, br * 1.25);
    });
    g.add(mesh);
    // a halo on exposed atoms
    if (o.highlight !== false) {
      const ex = slab.atoms.filter(a => a.cut > 0);
      const halo = new THREE.InstancedMesh(sphere, new THREE.MeshBasicMaterial({ color: o.cutColor || '#d81bd8', transparent: true, opacity: 0.28, depthWrite: false }), ex.length);
      ex.forEach((a, n) => { const r = (atomScale * element(a.el).radius + 0.12) * 1.7; m4.makeScale(r, r, r).setPosition(a.pos); halo.setMatrixAt(n, m4); });
      g.add(halo);
    }
  }
  if (o.plane !== false) {
    const W = slab.width;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(W, W), new THREE.MeshBasicMaterial({ color: o.planeColor || '#7fb3e6', transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
    plane.rotation.x = -Math.PI / 2;
    g.add(plane);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(W, W)), new THREE.LineBasicMaterial({ color: LOOK.cellLines }));
    edge.rotation.x = -Math.PI / 2;
    g.add(edge);
  }
  return g;
}

// Distinct terminations of a face: plateaus of the cost scan, each described by what the
// surface exposes (open metal sites on nodes, dangling linker ends, or both).
export function terminations(st, h, bu, steps = 240) {
  const { d } = dOf(st, h);
  const area = volume(st) / d;
  // each plane position: its cost and what it exposes; a termination is a run of
  // positions that agree on all three
  const rows = [];
  for (let k = 0; k < steps; k++) {
    const z = (k + 0.5) / steps;
    const c = cutsAt(st, h, z, true, bu), ex = exposedAt(st, h, z, bu);
    rows.push({ z, cost: c.cost, metal: ex.metal, ligand: ex.ligand });
  }
  const sig = r => `${r.cost}|${r.metal}|${r.ligand}`;
  let s0 = rows.findIndex((r, i) => sig(r) !== sig(rows[(i + steps - 1) % steps]));
  if (s0 < 0) s0 = 0;
  const runs = [];
  for (let k = 0; k < steps;) {
    const r = rows[(s0 + k) % steps];
    let len = 0;
    while (len < steps && sig(rows[(s0 + k + len) % steps]) === sig(r)) len++;
    runs.push({ z: ((s0 + k + (len - 1) / 2) % steps + 0.5) / steps, cost: r.cost, width: len / steps,
      metalPerNm2: r.metal / area * 100, ligandPerNm2: r.ligand / area * 100 });
    k += len;
  }
  const seen = new Set(), uniq = [];
  for (const t of runs.sort((a, b) => a.cost - b.cost || b.width - a.width)) {
    const key = `${t.cost}|${t.metalPerNm2.toFixed(2)}|${t.ligandPerNm2.toFixed(2)}`;
    if (seen.has(key) || t.width < 0.004) continue;
    seen.add(key);
    const site = bu.cof ? 'open node sites' : 'open metal sites';
    t.label = t.metalPerNm2 > 0.01 && t.ligandPerNm2 < 0.01 ? `nodes on top (${site})`
      : t.ligandPerNm2 > 0.01 && t.metalPerNm2 < 0.01 ? 'linkers on top (dangling linker ends)'
      : t.metalPerNm2 < 0.01 && t.ligandPerNm2 < 0.01 ? 'between layers (no bonds broken)' : 'nodes and linkers exposed';
    uniq.push(t);
  }
  return uniq.slice(0, 6);
}

// Per unit cell of surface: metal atoms and ligand atoms that lose a bond at plane z.
function exposedAt(st, h, z, bu) {
  let metal = 0, ligand = 0;
  const height = (i, extra) => {
    const u = bu.units[bu.unit[i]], o = bu.off[i];
    return dot3(h, u.c.map((x, k) => x - o[k] + extra[k]));
  };
  for (const b of st.bonds) {
    if (bu.unit[b.i] === bu.unit[b.j] && b.shift.every((x, k) => x + bu.off[b.i][k] - bu.off[b.j][k] === 0)) continue;
    const A = st.atoms[b.i], B = st.atoms[b.j];
    if (A.el === 'H' || B.el === 'H') continue;
    const sa = height(b.i, [0, 0, 0]), sb = height(b.j, b.shift);
    const lo = Math.min(sa, sb), hi = Math.max(sa, sb);
    const n = Math.max(0, Math.floor(hi - z) - Math.ceil(lo - z) + 1);
    if (!n) continue;
    // the atom of the lower unit is the one left on the surface; count by its unit kind
    const low = sa < sb ? b.i : b.j;
    if (bu.units[bu.unit[low]].kind === 'node') metal += n; else ligand += n;
  }
  return { metal, ligand };
}
