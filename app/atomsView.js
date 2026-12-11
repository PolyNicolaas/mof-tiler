// Atom-and-bond drawing for the viewer (instanced, so 50k+ atoms stay interactive).
import * as THREE from './vendor/three.module.js';
import { surface } from './look.js';
import { element } from './elements.js';
import { balls, sticks, cellBox, groupBy } from './meshes.js';

export const ATOM_DEFAULTS = {
  showHydrogens: false,    // hidden by default
  style: 'ballstick',      // 'ballstick' | 'stick' | 'spacefill'
  atomScale: 0.35,         // ball radius = scale * covalent radius (ball & stick)
  bondRadius: 0.16,        // Å
  repeat: [1, 1, 1],       // unit cells along a, b, c
  showCell: true,
  elementColors: {},       // overrides, e.g. { Zr: '#00ffcc' }
  elementSizes: {},        // ball size per element, times the usual, e.g. { Zr: 1.6, C: 0.8 }
  hiddenElements: [],      // elements not drawn (with their bonds)
  bondColor: null,         // one colour for every bond; null: each half in its atom's colour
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
  const hiddenEl = new Set(o.hiddenElements || []);
  const shown = i => (o.showHydrogens || st.atoms[i].el !== 'H') && !hiddenEl.has(st.atoms[i].el);
  const wrapF = f => f.map(x => x - Math.floor(x));
  const org = o.origin || [0, 0, 0];
  const reps = [];
  for (let a = 0; a < o.repeat[0]; a++) for (let b = 0; b < o.repeat[1]; b++) for (let c = 0; c < o.repeat[2]; c++) reps.push([org[0] + a, org[1] + b, org[2] + c]);
  const keep = o.clip || (() => true);       // optional filter on Cartesian positions

  const at = i => st.atoms[i];
  const posIn = (frac, rep) => cart(wrapF(frac).map((x, d) => x + rep[d]));
  const size = el => (o.elementSizes && o.elementSizes[el]) || 1;
  const radius = el => size(el) * (o.style === 'spacefill' ? element(el).radius * 1.6 : o.style === 'stick' ? o.bondRadius : o.atomScale * element(el).radius + 0.12);
  const pickables = [];

  // ---- atoms, one instanced mesh per element (atomIndex: which atom each copy is, for picking)
  const shownAtoms = st.atoms.map((a, i) => i).filter(shown);
  for (const [el, idx] of groupBy(shownAtoms, i => at(i).el)) {
    const placed = [];
    for (const rep of reps) for (const i of idx) { const p = posIn(at(i).frac, rep); if (keep(p)) placed.push([i, p]); }
    if (!placed.length) continue;
    const r = radius(el);
    const mesh = balls(placed.map(([, p]) => [p, r]), material(o, colorOf(el)));
    mesh.userData.atomIndex = placed.map(([i]) => i);
    group.add(mesh); pickables.push(mesh);
  }

  // ---- bonds: each atom draws its half of every bond, coloured by that atom
  if (o.style !== 'spacefill') {
    const halves = [];                 // [el, from, to]
    for (const b of st.bonds) {
      if (!shown(b.i) || !shown(b.j)) continue;
      // vector from i to j in fractional coordinates (frame independent)
      const dv = at(b.j).frac.map((x, d) => x + b.shift[d] - at(b.i).frac[d]);
      for (const rep of reps) {
        const fi = wrapF(at(b.i).frac).map((x, d) => x + rep[d]), fj = wrapF(at(b.j).frac).map((x, d) => x + rep[d]);
        const pi = cart(fi), pj = cart(fj);
        if (keep(pi)) halves.push([at(b.i).el, pi, pi.clone().lerp(cart(fi.map((x, d) => x + dv[d])), 0.5)]);   // i's half, towards j
        if (keep(pj)) halves.push([at(b.j).el, pj, pj.clone().lerp(cart(fj.map((x, d) => x - dv[d])), 0.5)]);   // j's half, towards i
      }
    }
    // bonds take their atoms' colours (half each), or one colour for all
    if (o.bondColor) group.add(sticks(halves.map(h => [h[1], h[2]]), o.bondRadius, material(o, o.bondColor)));
    else for (const [el, list] of groupBy(halves, h => h[0])) group.add(sticks(list.map(h => [h[1], h[2]]), o.bondRadius, material(o, colorOf(el))));
  }

  // ---- selection halo
  if (selection.size) {
    const list = [];
    for (const rep of reps) for (const i of [...selection].filter(shown)) list.push([posIn(at(i).frac, rep), radius(at(i).el) * 1.35 + 0.25]);
    group.add(balls(list, new THREE.MeshBasicMaterial({ color: o.selectionColor, transparent: true, opacity: 0.45, depthWrite: false })));
  }

  // ---- pores: see-through spheres, one colour per pore size (o.pores from pores.js)
  if (o.pores && o.pores.list.length) {
    const kindOf = r => Math.max(0, o.pores.kinds.findIndex(k => Math.abs(k.d - 2 * r) < 0.4));
    const placed = [];
    // a pore on a cell face, edge or corner is drawn on every side of the shown cells, as atoms
    // are, so the picture is symmetric (not only at the low end of each axis)
    const eps = 1e-3;
    for (const pr of o.pores.list) {
      const f = wrapF(pr.frac).map(x => (x > 1 - eps ? 0 : x));
      const ks = f.map((x, d) => { const out = []; for (let k = 0; k <= o.repeat[d]; k++) if (x + k <= o.repeat[d] + eps) out.push(k); return out; });
      for (const a of ks[0]) for (const b of ks[1]) for (const c of ks[2]) {
        const p = cart([org[0] + a + f[0], org[1] + b + f[1], org[2] + c + f[2]]);
        if (keep(p)) placed.push([kindOf(pr.r), p, pr.r]);
      }
    }
    const hid = new Set(o.pores.hidden || []);
    for (const [k, list] of groupBy(placed, x => x[0])) {
      if (hid.has(k)) continue;
      // size: drawn smaller than measured (so the framework shows in front); opaque spheres
      // write depth, or atoms behind them show through
      const op = o.pores.opacity ?? 0.2, solid = op >= 0.99, sc = o.pores.size ?? 1;
      const mesh = balls(list.map(x => [x[1], x[2] * sc]), new THREE.MeshPhysicalMaterial({ color: o.pores.colors[k % o.pores.colors.length], transparent: !solid, opacity: op, depthWrite: solid, roughness: 0.4, clearcoat: 0.5 }));
      mesh.renderOrder = 2;
      group.add(mesh);
    }
  }

  if (o.showCell) group.add(cellBox(cart, o.repeat));

  const center = cart(o.repeat.map((x, d) => org[d] + x / 2));
  const radiusAll = cart(o.repeat).length() / 2 + 2;
  return { group, pickables, center, radius: radiusAll };
}
