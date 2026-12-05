// Atom-and-bond drawing for the viewer (instanced, so 50k+ atoms stay interactive).
import * as THREE from './vendor/three.module.js';
import { surface, LOOK } from './look.js';
import { element } from './elements.js';

export const ATOM_DEFAULTS = {
  showHydrogens: false,    // hidden by default
  style: 'ballstick',      // 'ballstick' | 'stick' | 'spacefill'
  atomScale: 0.35,         // ball radius = scale * covalent radius (ball & stick)
  bondRadius: 0.16,        // Å
  repeat: [1, 1, 1],       // unit cells along a, b, c
  showCell: true,
  elementColors: {},       // overrides, e.g. { Zr: '#00ffcc' }
  selectionColor: '#ffcc00',
};

function material(opts, color) {
  return surface(color, { opacity: opts.atomOpacity ?? 1 });
}

// Build a THREE.Group for structure `st`; returns { group, pickables, center, radius }
export function buildStructure(st, o, selection = new Set()) {
  const group = new THREE.Group();
  const M = st.cell;
  const cart = f => new THREE.Vector3(
    M[0][0] * f[0] + M[0][1] * f[1] + M[0][2] * f[2],
    M[1][0] * f[0] + M[1][1] * f[1] + M[1][2] * f[2],
    M[2][0] * f[0] + M[2][1] * f[1] + M[2][2] * f[2]);
  const colorOf = el => o.elementColors[el] || element(el).color;
  const shown = i => o.showHydrogens || st.atoms[i].el !== 'H';
  const wrapF = f => f.map(x => x - Math.floor(x));
  const org = o.origin || [0, 0, 0];
  const reps = [];
  for (let a = 0; a < o.repeat[0]; a++) for (let b = 0; b < o.repeat[1]; b++) for (let c = 0; c < o.repeat[2]; c++) reps.push([org[0] + a, org[1] + b, org[2] + c]);
  const keep = o.clip || (() => true);       // optional filter on Cartesian positions

  // ---- atoms, one instanced mesh per element
  const byEl = new Map();
  st.atoms.forEach((at, i) => { if (shown(i)) { if (!byEl.has(at.el)) byEl.set(at.el, []); byEl.get(at.el).push(i); } });
  const sphere = new THREE.SphereGeometry(1, 20, 14);
  const pickables = [];
  const radius = el => o.style === 'spacefill' ? element(el).radius * 1.6 : o.style === 'stick' ? o.bondRadius : o.atomScale * element(el).radius + 0.12;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  for (const [el, idx] of byEl) {
    const r = radius(el);
    const placed = [];
    for (const rep of reps) for (const i of idx) {
      const p = cart(wrapF(st.atoms[i].frac).map((x, d) => x + rep[d]));
      if (keep(p)) placed.push([i, p]);
    }
    if (!placed.length) continue;
    const mesh = new THREE.InstancedMesh(sphere, material(o, colorOf(el)), placed.length);
    mesh.userData.atomIndex = [];
    placed.forEach(([i, p], k) => { m4.compose(p, q, sc.set(r, r, r)); mesh.setMatrixAt(k, m4); mesh.userData.atomIndex.push(i); });
    group.add(mesh); pickables.push(mesh);
  }

  // ---- bonds: each atom draws its half of every bond, coloured by that atom
  if (o.style !== 'spacefill') {
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
    cyl.translate(0, 0.5, 0);          // from origin along +y, length 1
    const halves = new Map();          // el -> [[from, to]]
    const push = (i, pi, pj) => {
      const el = st.atoms[i].el;
      if (!halves.has(el)) halves.set(el, []);
      halves.get(el).push([pi, pi.clone().lerp(pj, 0.5)]);
    };
    for (const b of st.bonds) {
      if (!shown(b.i) || !shown(b.j)) continue;
      // vector from i to j in fractional coordinates (frame independent)
      const dv = st.atoms[b.j].frac.map((x, d) => x + b.shift[d] - st.atoms[b.i].frac[d]);
      for (const rep of reps) {
        const fi = wrapF(st.atoms[b.i].frac).map((x, d) => x + rep[d]);
        const fj = wrapF(st.atoms[b.j].frac).map((x, d) => x + rep[d]);
        const pi = cart(fi), pj = cart(fj);
        if (keep(pi)) push(b.i, pi, cart(fi.map((x, d) => x + dv[d])));     // i's half, towards j
        if (keep(pj)) push(b.j, pj, cart(fj.map((x, d) => x - dv[d])));     // j's half, towards i
      }
    }
    const up = new THREE.Vector3(0, 1, 0);
    for (const [el, segs] of halves) {
      const mesh = new THREE.InstancedMesh(cyl, material(o, colorOf(el)), segs.length);
      segs.forEach(([a, b], k) => {
        const dir = b.clone().sub(a); const len = dir.length();
        q.setFromUnitVectors(up, dir.normalize());
        m4.compose(a, q, sc.set(o.bondRadius, len, o.bondRadius));
        mesh.setMatrixAt(k, m4);
      });
      group.add(mesh);
    }
  }

  // ---- selection halo
  if (selection.size) {
    const sel = [...selection].filter(shown);
    const mesh = new THREE.InstancedMesh(sphere, new THREE.MeshBasicMaterial({ color: o.selectionColor, transparent: true, opacity: 0.45, depthWrite: false }), sel.length * reps.length);
    let k = 0;
    for (const rep of reps) for (const i of sel) {
      const f = wrapF(st.atoms[i].frac).map((x, d) => x + rep[d]);
      const r = radius(st.atoms[i].el) * 1.35 + 0.25;
      m4.compose(cart(f), q.identity(), sc.set(r, r, r));
      mesh.setMatrixAt(k++, m4);
    }
    group.add(mesh);
  }

  // ---- pores: see-through spheres, one colour per pore size (o.pores from pores.js)
  if (o.pores && o.pores.list.length) {
    const kinds = o.pores.kinds;
    const kindOf = r => kinds.findIndex(k => Math.abs(k.d - 2 * r) < 0.4);
    const byKind = new Map();
    for (const rep of reps) for (const pr of o.pores.list) {
      const f = wrapF(pr.frac).map((x, d) => x + rep[d]);
      const p = cart(f);
      if (!keep(p)) continue;
      const k = Math.max(0, kindOf(pr.r));
      if (!byKind.has(k)) byKind.set(k, []);
      byKind.get(k).push([p, pr.r]);
    }
    for (const [k, list] of byKind) {
      const mat = new THREE.MeshPhysicalMaterial({ color: o.pores.colors[k % o.pores.colors.length], transparent: true, opacity: o.pores.opacity ?? 0.45, depthWrite: false, roughness: 0.4, clearcoat: 0.5 });
      const mesh = new THREE.InstancedMesh(sphere, mat, list.length);
      list.forEach(([p, r], i) => { m4.compose(p, q.identity(), sc.set(r, r, r)); mesh.setMatrixAt(i, m4); });
      mesh.renderOrder = 2;
      group.add(mesh);
    }
  }

  // ---- unit cell box
  if (o.showCell) {
    const R = o.repeat, pts = [];
    const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1]].map(c => c.map((x, d) => x * R[d]));
    const E = [[0, 1], [0, 2], [0, 3], [1, 4], [1, 5], [2, 4], [2, 6], [3, 5], [3, 6], [4, 7], [5, 7], [6, 7]];
    for (const [a, b] of E) pts.push(cart(corners[a]), cart(corners[b]));
    group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: LOOK.cellLines })));
  }

  const center = cart(o.repeat.map((x, d) => org[d] + x / 2));
  const radiusAll = cart(o.repeat).length() / 2 + 2;
  return { group, pickables, center, radius: radiusAll };
}
