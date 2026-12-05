// A crystal growing from a nucleus, shown across length scales.
//
// Kinetics: every face starts at the same distance h0 from the centre (a near-spherical
// nucleus about one cell across) and moves out at its own rate: h_i(t) = h0 + r_i t.
// Fast faces shrink and vanish; the shape tends to the kinetic Wulff shape of the rates.
// Rates may change at a given size (e.g. a modulator added part-way): from then on the
// faces move at the new rates.
//
// Display: the camera zooms out as the crystal grows (log of size against time), with a
// scale bar. Three representations, cross-faded:
//   cages     - tiles of the natural tiling whose centres are inside the crystal
//   cells     - unit cells (parallelepipeds) inside the crystal
//   polyhedron - the faceted crystal
import * as THREE from './vendor/three.module.js';
import { wulffShape, planeNormal } from './morphology.js';
import { surface, applyLighting, LOOK } from './look.js';

export const GROWTH_DEFAULTS = {
  startCells: 1,          // nucleus diameter, in unit cells
  endSize: 1e5,           // final size, Angstrom (1e5 = 10 um)
  seconds: 12, fps: 30,
  cagesUpTo: 2.5,         // cages are shown up to this many cells across
  cellsUpTo: 40,          // unit-cell blocks up to this many cells across
  fade: 0.25,             // cross-fade width, in decades of size
  change: null,           // { atSize: Angstrom, mult: [...] }: new rate multipliers from that size on
  view: [1, 0.8, 1.6],    // Cartesian view direction (at the start)
  orbit: 0,               // degrees the camera turns round the crystal over the video
  bob: 0,                 // degrees of up-and-down sweep (one cycle over the video)
  fill: 0.62,             // fraction of the frame height the crystal fills
  colors: null,           // per family (polyhedron)
  cellColor: '#9ab7d8',
};

const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export class Growth {
  // cry: { families, base, mult, cell }; tiles: viewer with a tiling loaded, or null
  constructor(viewer, cry, options = {}) {
    this.v = viewer; this.cry = cry;
    this.o = { ...GROWTH_DEFAULTS, ...options };
    // cell size: the longest cell edge (plate- or needle-shaped cells too)
    const a = Math.max(...cry.cell.map(r => Math.hypot(...r)));
    this.a = a;
    this.h0 = this.o.startCells * a / 2;
    this.rates1 = cry.base.map((b, i) => b * cry.mult[i]);
    this.rates2 = this.o.change ? cry.base.map((b, i) => b * this.o.change.mult[i]) : null;
    this.normals = cry.families.map(f => f.members.map(h => planeNormal(h, cry.cell)));
    this.frames = Math.round(this.o.seconds * this.o.fps);
    this.tChange = this.o.change ? this.timeForSize(this.o.change.atSize, true) : Infinity;
  }

  // face distances at time t (piecewise linear if rates change)
  distances(t) {
    const { h0, rates1, rates2, tChange } = this;
    if (!rates2 || t <= tChange) return rates1.map(r => h0 + r * t);
    return rates1.map((r, i) => h0 + r * tChange + rates2[i] * (t - tChange));
  }
  shapeAt(t) { return wulffShape(this.cry.families, this.cry.cell, this.distances(t)); }
  sizeOf(shape) { return 2 * Math.max(...shape.vertices.map(v => v.length())); }
  // time at which the crystal reaches a size (largest diameter), by bisection
  timeForSize(L, firstPhase = false) {
    const f = t => {
      const d = firstPhase ? this.rates1.map(r => this.h0 + r * t) : this.distances(t);
      return 2 * Math.max(...wulffShape(this.cry.families, this.cry.cell, d).vertices.map(v => v.length()));
    };
    let lo = 0, hi = 1;
    while (f(hi) < L) hi *= 2;
    for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (f(m) < L) lo = m; else hi = m; }
    return hi;
  }
  // frame k -> target size (log spaced from the nucleus to the end size)
  sizeAt(k) {
    const L0 = this.o.startCells * this.a, L1 = this.o.endSize;
    const u = this.frames > 1 ? k / (this.frames - 1) : 1;
    return L0 * Math.pow(L1 / L0, u);
  }
  weights(L) {
    const cells = L / this.a, w = this.o.fade;
    const lc = Math.log10(cells);
    const cagesOut = this.v.data ? smooth((Math.log10(this.o.cagesUpTo) + w / 2 - lc) / w) : 0;
    const polyIn = smooth((lc - (Math.log10(this.o.cellsUpTo) - w / 2)) / w);
    return { cages: cagesOut, cells: Math.max(0, 1 - cagesOut) * (1 - polyIn), poly: polyIn };
  }

  // ------------------------------------------------------------ drawing one frame
  renderFrame(k) {
    const L = this.sizeAt(k);
    const t = L <= this.o.startCells * this.a ? 0 : this.timeForSize(L);
    const shape = this.shapeAt(t);
    const size = this.sizeOf(shape);
    const w = this.weights(size);
    const v = this.v;
    const planes = [];
    this.cry.families.forEach((f, i) => {
      const d = this.distances(t)[i];
      for (const n of this.normals[i]) planes.push({ n, d });
    });
    // cages (uses the viewer's tiling; build() clears the group)
    if (w.cages > 0.003 && v.data) {
      const maxSize = this._maxTile || (this._maxTile = Math.max(...v.data.tiles.map(tl => {
        const c = new THREE.Vector3(...tl.center); let r = 0;
        for (const f of tl.faces) for (const p of f) r = Math.max(r, c.distanceTo(new THREE.Vector3(...p)));
        return r;
      })));
      Object.assign(v.opts, { shells: 0, cutFront: false, clipShape: planes, tileOpacity: Math.min(1, w.cages * 1.15),
        radius: (size / 2 + maxSize) / (2 * maxSize), hidden: [], hiddenTiles: [] });
      v.build(false);
      v.opts.clipShape = null;
    } else {
      v.group.clear(); v.lineMaterials = [];
      applyLighting(v);
    }
    // the centre of the crystal: the centre tile if a tiling is shown, else the origin
    const centre = v.data ? this._centre || (this._centre = v.clusterInstances().center.clone()) : new THREE.Vector3();
    const extra = new THREE.Group(); extra.position.copy(centre);
    if (w.cells > 0.003) extra.add(this.cellBlocks(shape, planes, w.cells, centre));
    if (w.poly > 0.003) extra.add(this.polyhedron(shape, w.poly));
    v.group.add(extra);
    // camera: fixed direction, distance so the crystal fills the frame
    const dir = new THREE.Vector3(...this.o.view).normalize();
    // orbit: turn the view direction about the vertical screen axis, eased in and out
    const u = this.frames > 1 ? k / (this.frames - 1) : 0;
    if (this.o.orbit || this.o.bob) {
      const ease = x => 0.5 - 0.5 * Math.cos(Math.PI * x);
      const up = new THREE.Vector3(0, 1, 0);
      dir.applyAxisAngle(up, THREE.MathUtils.degToRad(this.o.orbit * ease(u)));
      const side = new THREE.Vector3().crossVectors(up, dir).normalize();
      dir.applyAxisAngle(side, THREE.MathUtils.degToRad(this.o.bob * Math.sin(2 * Math.PI * u)));
    }
    // frame the crystal, and while unit cells are drawn at least one whole cell
    const cellR = 0.5 * Math.hypot(...[0, 1, 2].map(k => this.cry.cell[0][k] + this.cry.cell[1][k] + this.cry.cell[2][k]));
    const R = w.cells > 0.003 ? Math.max(size / 2, cellR) : size / 2;
    const dist = R / Math.tan((v.camera.fov / 2) * Math.PI / 180) / this.o.fill;
    v.controls.target.copy(centre);
    v.camera.position.copy(centre).add(dir.multiplyScalar(dist));
    v.camera.near = dist / 50; v.camera.far = dist * 50; v.camera.updateProjectionMatrix();
    v.controls.update();
    v.render();
    return { size, weights: w, visibleHeight: 2 * dist * Math.tan((v.camera.fov / 2) * Math.PI / 180) };
  }

  cellBlocks(shape, planes, opacity, centre) {
    const cell = this.cry.cell;
    const A = cell.map(r => new THREE.Vector3(...r));
    const geo = new THREE.BoxGeometry(1, 1, 1);
    // map the unit cube to the cell parallelepiped, slightly shrunk to show the bricks
    const M = new THREE.Matrix4().makeBasis(A[0], A[1], A[2]).multiply(new THREE.Matrix4().makeScale(0.9, 0.9, 0.9));
    geo.applyMatrix4(M);
    const R = this.sizeOf(shape) / 2;
    const Mi = new THREE.Matrix3().set(...[0, 1, 2].flatMap(r => [A[0].getComponent(r), A[1].getComponent(r), A[2].getComponent(r)])).invert();
    // cells near the centre: the range of indices covering the bounding sphere
    const span = [0, 1, 2].map(k => Math.ceil(R / A[k].length()) + 1);
    // cell centres measured from the crystal centre (which sits at 'centre' in the frame of the cell)
    const c0 = new THREE.Vector3().copy(centre).applyMatrix3(Mi);     // fractional
    const base = [0, 1, 2].map(k => Math.floor(c0.getComponent(k)));
    const P = planes.map(p => ({ n: new THREE.Vector3(...p.n), d: p.d }));
    const offsets = [];
    for (let i = -span[0]; i <= span[0]; i++) for (let j = -span[1]; j <= span[1]; j++) for (let k = -span[2]; k <= span[2]; k++) {
      const f = new THREE.Vector3(base[0] + i + 0.5, base[1] + j + 0.5, base[2] + k + 0.5);
      const x = A[0].clone().multiplyScalar(f.x).add(A[1].clone().multiplyScalar(f.y)).add(A[2].clone().multiplyScalar(f.z)).sub(centre);
      if (P.every(p => p.n.dot(x) <= p.d)) offsets.push(x);
    }
    // a nucleus smaller than one cell still shows the cell it sits in
    if (!offsets.length) {
      const f = new THREE.Vector3(base[0] + 0.5, base[1] + 0.5, base[2] + 0.5);
      offsets.push(A[0].clone().multiplyScalar(f.x).add(A[1].clone().multiplyScalar(f.y)).add(A[2].clone().multiplyScalar(f.z)).sub(centre));
    }
    const mat = surface(this.o.cellColor, { opacity });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, offsets.length));
    const m = new THREE.Matrix4();
    offsets.forEach((x, idx) => { m.makeTranslation(x.x, x.y, x.z); mesh.setMatrixAt(idx, m); });
    mesh.count = offsets.length;
    return mesh;
  }

  polyhedron(shape, opacity) {
    const g = new THREE.Group();
    const colors = this.o.colors || this.cry.families.map(() => '#7fb3e6');
    const byFam = new Map(), seg = [];
    for (const f of shape.faces) {
      const P = f.polygon, c = P.reduce((a, q) => a.clone().add(q), new THREE.Vector3()).multiplyScalar(1 / P.length);
      if (!byFam.has(f.family)) byFam.set(f.family, []);
      const arr = byFam.get(f.family);
      for (let k = 0; k < P.length; k++) {
        const a = P[k], b = P[(k + 1) % P.length];
        arr.push(c.x, c.y, c.z, a.x, a.y, a.z, b.x, b.y, b.z);
        seg.push(a, b);
      }
    }
    for (const [fam, pos] of byFam) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      g.add(new THREE.Mesh(geo, surface(colors[fam], { flatShading: true, side: THREE.DoubleSide, opacity })));
    }
    const lg = new THREE.BufferGeometry().setFromPoints(seg);
    g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: LOOK.outline, transparent: true, opacity })));
    return g;
  }
}

// A scale bar: a 'nice' length (1, 2 or 5 x 10^n) about a fifth of the frame width.
export function scaleBar(visibleHeight, pxHeight, pxWidth) {
  const perPx = visibleHeight / pxHeight;                    // Angstrom per pixel
  const target = perPx * pxWidth * 0.2;
  const p = Math.pow(10, Math.floor(Math.log10(target)));
  const len = [5, 2, 1].map(m => m * p).find(x => x <= target) || p;
  const nm = len / 10;
  const text = nm >= 1000 ? `${+(nm / 1000).toPrecision(3)} µm` : nm >= 1 ? `${+nm.toPrecision(3)} nm` : `${+(len).toPrecision(3)} Å`;
  return { px: len / perPx, text };
}
