// A crystal growing from a nucleus, shown across length scales.
//
// Kinetics: every face starts at the same distance h0 from the centre (a near-spherical
// nucleus about one cell across) and moves out at its own rate: dh_i/dt = r_i. Fast faces
// shrink and vanish; the shape tends to the kinetic Wulff shape of the rates.
// The rates may follow a schedule over the growth (o.schedule): each family has a rate at the
// start and one at the end, and changes between them either gradually (geometrically, with
// the logarithm of the crystal's size: the same change per tenfold growth) or all at once at
// a given size (a modulator added part-way). The faces' distances are integrated in small
// steps of size, kept in a table, and looked up for each frame.
//
// Display: the camera zooms out as the crystal grows (log of size against time), with a
// scale bar. Three representations, cross-faded:
//   cages     - tiles of the natural tiling whose centres are inside the crystal
//   cells     - unit cells (parallelepipeds) inside the crystal
//   polyhedron - the faceted crystal
import * as THREE from './vendor/three.module.js';
import { niceLength } from './annotate.js';
import { shapeFaces } from './meshes.js';
import { wulffShape, planeNormal } from './morphology.js';
import { surface, applyLighting, LOOK } from './look.js';
import { ConvexHull } from './vendor/ConvexHull.js';

export const GROWTH_DEFAULTS = {
  startCells: 1,          // nucleus diameter, in unit cells
  by: 'size',             // 'size': grow to endSize, drawn as cages, then cells, then the faceted crystal;
                          // 'cells': grow until endCells unit cells are inside, drawn as cells (or cages) throughout
  endSize: 1e5,           // final size, Angstrom (1e5 = 10 um), with by 'size'
  endCells: 2000,         // unit cells in the final crystal, with by 'cells'
  draw: 'blocks',         // with by 'cells': 'blocks' (a block per unit cell) or 'cages' (the tiling's cages inside)
  seconds: 12, fps: 30,
  cagesUpTo: 2.5,         // cages are shown up to this many cells across
  cellsUpTo: 40,          // unit-cell blocks up to this many cells across
  fade: 0.25,             // cross-fade width, in decades of size
  change: null,           // { atSize: Angstrom, mult: [...] }: new rate multipliers from that size on
  schedule: null,         // { start: [mult], end: [mult], mode: 'gradual' | 'sudden', atSize: Angstrom }
  view: [1, 0.8, 1.6],    // Cartesian view direction (at the start)
  orbit: 0,               // degrees the camera turns round the crystal over the video
  bob: 0,                 // degrees of up-and-down sweep (one cycle over the video)
  fill: 0.62,             // fraction of the frame height the crystal fills
  colors: null,           // per family (polyhedron)
  cellColor: '#9ab7d8',
  blockShape: 'cell',     // each unit cell drawn as 'cell': its Wigner-Seitz cell (space-filling, with the
                          // lattice's own symmetry: a hexagonal prism for a hexagonal lattice), or 'box':
                          // the cell's parallelepiped
  blockColor: 'face',     // 'face': each block in the colour of the face family it lies under; 'one': cellColor
};

// The Wigner-Seitz cell of a lattice (rows of A: the cell vectors): the points nearer the origin
// than any other lattice point, as triangles (BufferGeometry) and its outline (edges between
// faces that are not in one plane)
export function wignerSeitz(A) {
  const V = A.map(r => new THREE.Vector3(...r));
  const dual = [];
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
    if (!i && !j && !k) continue;
    const g = new THREE.Vector3().addScaledVector(V[0], i).addScaledVector(V[1], j).addScaledVector(V[2], k);
    dual.push(g.clone().multiplyScalar(2 / g.lengthSq()));          // plane x·ĝ = |g|/2, as a dual point
  }
  const hull = new ConvexHull().setFromPoints(dual), verts = [];
  for (const f of hull.faces) if (f.constant > 1e-12) verts.push(f.normal.clone().multiplyScalar(1 / f.constant));
  const cell = new ConvexHull().setFromPoints(verts), pos = [];
  for (const f of cell.faces) { let e = f.edge; do { const p = e.head().point; pos.push(p.x, p.y, p.z); e = e.next; } while (e !== f.edge); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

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
    // the rate schedule (multipliers of the model's rates, per family)
    const sch = this.o.schedule || (this.o.change ? { start: cry.mult, end: this.o.change.mult, mode: 'sudden', atSize: this.o.change.atSize } : null);
    this.schedule = sch;
    this.normals = cry.families.map(f => f.members.map(h => planeNormal(h, cry.cell)));
    this.frames = Math.round(this.o.seconds * this.o.fps);
    this.cull = true;          // frames draw only the side the camera sees; the kept last frame draws all round
    if (this.o.by === 'cells') {
      // grow until the crystal holds endCells unit cells: integrate past the size that takes
      // (further if a long thin crystal needs it), then find when the count is reached.
      // Count around the same centre the frames are drawn about.
      this.centre = this.crystalCentre();
      const N = Math.min(1e7, Math.max(1, Math.round(+this.o.endCells || 1)));   // a typed value is not held to the field's limits
      // a gradual rate change runs to the final size, which is only known once the count is
      // found: start from an estimate and settle it (a few rounds)
      this.Lsched = 2 * a * Math.cbrt(N);
      for (let round = 0; round < 3; round++) {
        this.o.endSize = this.Lsched * 1.3;
        this.buildPath();
        for (let k = 0; k < 8 && this.cellsAt(this.path[this.path.length - 1].t) < N; k++) { this.o.endSize *= 1.6; this.buildPath(); }
        // first over the table's rows, then between the two that bracket the count
        const P = this.path; let lo = 0, hi = P.length - 1;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.cellsAt(P[m].t) < N) lo = m; else hi = m; }
        let tl = P[lo].t, th = P[hi].t;
        for (let k = 0; k < 12; k++) { const m = (tl + th) / 2; if (this.cellsAt(m) < N) tl = m; else th = m; }
        this.tEnd = th;
        const L = this.sizeOf(this.shapeAt(th)), settled = Math.abs(L / this.Lsched - 1) < 0.02;
        this.Lsched = L;
        if (settled || !(this.schedule && this.schedule.mode === 'gradual')) break;
      }
      this.o.endSize = this.Lsched;
    } else this.buildPath();
  }
  // The lattice inside the crystal at time t, row by row. A point of the lattice is
  // A·(base + ijk + f) (f: the fractional offset of what is counted, a cell centre by default);
  // it is inside when it is inside every face plane. Along one row (i, j fixed) each plane
  // bounds k from one side, so a row is an interval of k found without visiting its points:
  // counting a million cells takes as long as counting a thousand.
  // rows(t, centre, { f, slack, near, facing }) -> { count, rows: [[i, j, k0, k1, s0, s1]] }
  //   near: also give, per row, the interval [s0, s1] of points deeper than 'near' below every
  //   face (or below every face that turns towards 'facing'): the points of the row outside it
  //   are the ones near the surface, the only ones that can be seen.
  lattice(t, centre = new THREE.Vector3(), { f = [0.5, 0.5, 0.5], slack = 0, near = null, facing = null, cell = this.cry.cell } = {}) {
    const d = this.distances(t), planes = [];
    this.cry.families.forEach((fam, i) => { for (const n of this.normals[i]) planes.push({ n: new THREE.Vector3(...n), d: d[i] + slack }); });
    const A = cell.map(r => new THREE.Vector3(...r));
    const Mi = new THREE.Matrix3().set(...[0, 1, 2].flatMap(r => [A[0].getComponent(r), A[1].getComponent(r), A[2].getComponent(r)])).invert();
    const R = this.sizeOf(wulffShape(this.cry.families, this.cry.cell, d)) / 2 + slack + A.reduce((m, v) => Math.max(m, v.length()), 0);
    // a box of i, j wide enough for the crystal's circumsphere (in units of the rows' spacing)
    const span = [0, 1].map(k => Math.ceil(R * Math.hypot(...[0, 1, 2].map(r => Mi.elements[r * 3 + k]))) + 1);
    const c0 = centre.clone().applyMatrix3(Mi), base = [0, 1, 2].map(k => Math.floor(c0.getComponent(k)));
    const a2 = planes.map(p => p.n.dot(A[2]));
    // (the camera is near enough to see a little past the faces turned square to it)
    const front = facing ? planes.map(p => p.n.dot(facing) / p.n.length() > -0.35) : planes.map(() => true);
    const rows = []; let count = 0;
    const x = new THREE.Vector3();
    for (let i = -span[0]; i <= span[0]; i++) for (let j = -span[1]; j <= span[1]; j++) {
      x.set(0, 0, 0).addScaledVector(A[0], base[0] + i + f[0]).addScaledVector(A[1], base[1] + j + f[1]).addScaledVector(A[2], base[2] + f[2]).sub(centre);
      let lo = -Infinity, hi = Infinity, ilo = -Infinity, ihi = Infinity;
      for (let q = 0; q < planes.length; q++) {
        const b = planes[q].n.dot(x), a = a2[q], dd = planes[q].d;
        // b + k a <= dd (inside); deep: b + k a <= dd - near
        if (Math.abs(a) < 1e-12) { if (b > dd) { lo = 1; hi = 0; break; } if (near != null && front[q] && b > dd - near) { ilo = 1; ihi = 0; } continue; }
        const k = (dd - b) / a;
        if (a > 0) hi = Math.min(hi, k); else lo = Math.max(lo, k);
        if (near != null && front[q]) { const kn = (dd - near - b) / a; if (a > 0) ihi = Math.min(ihi, kn); else ilo = Math.max(ilo, kn); }
      }
      const k0 = Math.ceil(lo - 1e-9), k1 = Math.floor(hi + 1e-9);
      if (k1 < k0) continue;
      count += k1 - k0 + 1;
      const s0 = Math.max(k0, Math.ceil(ilo - 1e-9)), s1 = Math.min(k1, Math.floor(ihi + 1e-9));
      rows.push([i, j, k0, k1, s0, s1]);
    }
    return { count, rows, A, base, centre, f };
  }
  // the lattice points of a lattice() result near the surface (all of them without 'near'), as
  // positions relative to the centre
  latticePoints(L, nearOnly) {
    const { rows, A, base, centre, f } = L, out = [], x = new THREE.Vector3();
    for (const [i, j, k0, k1, s0, s1] of rows) for (let k = k0; k <= k1; k++) {
      if (nearOnly && k >= s0 && k <= s1) { k = s1; continue; }       // the hidden middle of the row
      x.set(0, 0, 0).addScaledVector(A[0], base[0] + i + f[0]).addScaledVector(A[1], base[1] + j + f[1]).addScaledVector(A[2], base[2] + k + f[2]).sub(centre);
      out.push(x.clone());
    }
    return out;
  }
  // the unit cells inside the crystal at time t (all of them), as offsets from 'centre'
  cellOffsets(t, centre = new THREE.Vector3()) { return this.latticePoints(this.lattice(t, centre), false); }
  cellsAt(t) { return this.lattice(t, this.crystalCentre()).count; }
  // the crystal's centre: the centre tile if a tiling is shown, else the origin
  crystalCentre() {
    const v = this.v;
    if (!this._centre) this._centre = v && v.data ? v.clusterInstances().center.clone() : new THREE.Vector3();
    return this._centre;
  }

  // rates at a crystal size (Angstrom)
  ratesAt(L) {
    const base = this.cry.base, sch = this.schedule;
    if (!sch) return base.map((b, i) => b * this.cry.mult[i]);
    if (sch.mode === 'sudden') return base.map((b, i) => b * (L < sch.atSize ? sch.start[i] : sch.end[i]));
    const L0 = this.o.startCells * this.a, L1 = this.Lsched ?? this.o.endSize;
    const u = Math.min(1, Math.max(0, Math.log(L / L0) / Math.log(L1 / L0)));
    return base.map((b, i) => b * Math.pow(sch.start[i], 1 - u) * Math.pow(sch.end[i], u));
  }
  sizeOfDistances(d) { return 2 * Math.max(...wulffShape(this.cry.families, this.cry.cell, d).vertices.map(v => v.length())); }
  // the growth as a table: time, face distances and size, in steps of about 1% of the size
  buildPath() {
    const n = this.cry.families.length, Lend = this.o.endSize * 1.02;
    let t = 0, h = Array(n).fill(this.h0), L = this.sizeOfDistances(h);
    const path = [{ t, h: [...h], L }];
    for (let k = 0; k < 20000 && L < Lend; k++) {
      const r = this.ratesAt(L), rmax = Math.max(...r);
      let dt = 0.01 * L / (2 * rmax);
      // a sudden change lands exactly at its size: do not step across it
      const sch = this.schedule;
      if (sch && sch.mode === 'sudden' && L < sch.atSize) dt = Math.min(dt, Math.max(1e-9, (sch.atSize - L) / (2 * rmax)));
      t += dt; h = h.map((x, i) => x + r[i] * dt); L = this.sizeOfDistances(h);
      path.push({ t, h: [...h], L });
    }
    this.path = path;
  }
  // face distances at time t (from the table, interpolated)
  distances(t) {
    const P = this.path;
    if (t <= 0) return [...P[0].h];
    let lo = 0, hi = P.length - 1;
    if (t >= P[hi].t) return [...P[hi].h];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m].t <= t) lo = m; else hi = m; }
    const f = (t - P[lo].t) / (P[hi].t - P[lo].t);
    return P[lo].h.map((x, i) => x + f * (P[hi].h[i] - x));
  }
  shapeAt(t) { return wulffShape(this.cry.families, this.cry.cell, this.distances(t)); }
  sizeOf(shape) { return 2 * Math.max(...shape.vertices.map(v => v.length())); }
  // time at which the crystal reaches a size (largest diameter)
  timeForSize(L) {
    const P = this.path;
    if (L <= P[0].L) return 0;
    let lo = 0, hi = P.length - 1;
    if (L >= P[hi].L) return P[hi].t;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m].L <= L) lo = m; else hi = m; }
    const f = (L - P[lo].L) / (P[hi].L - P[lo].L);
    return P[lo].t + f * (P[hi].t - P[lo].t);
  }
  // frame k -> target size (log spaced from the nucleus to the end size)
  sizeAt(k) {
    const L0 = this.o.startCells * this.a, L1 = this.o.endSize;
    const u = this.frames > 1 ? k / (this.frames - 1) : 1;
    // counting cells: even steps of size, so the cells pile on at a steady pace
    if (this.o.by === 'cells') return L0 + (L1 - L0) * u;
    return L0 * Math.pow(L1 / L0, u);
  }
  weights(L) {
    if (this.o.by === 'cells') return this.o.draw === 'cages' && this.v.data ? { cages: 1, cells: 0, poly: 0 } : { cages: 0, cells: 1, poly: 0 };
    const cells = L / this.a, w = this.o.fade;
    const lc = Math.log10(cells);
    const cagesOut = this.v.data ? smooth((Math.log10(this.o.cagesUpTo) + w / 2 - lc) / w) : 0;
    const polyIn = smooth((lc - (Math.log10(this.o.cellsUpTo) - w / 2)) / w);
    return { cages: cagesOut, cells: Math.max(0, 1 - cagesOut) * (1 - polyIn), poly: polyIn };
  }

  // ------------------------------------------------------------ drawing one frame
  renderFrame(k) {
    const L = this.sizeAt(k);
    // counting cells, the last frame is the moment the count is reached
    const t = this.o.by === 'cells' && k === this.frames - 1 && this.tEnd != null ? this.tEnd : L <= this.o.startCells * this.a ? 0 : this.timeForSize(L);
    this._t = t; this.lastCells = null;
    this.disposeFrame();
    const shape = this.shapeAt(t);
    const size = this.sizeOf(shape);
    const w0 = this.weights(size), v = this.v;
    // one representation at a time, the one that leads (see-through cross-fades of solids
    // showed every hidden edge): cages, then cells, then the faceted crystal
    const lead = Object.entries(w0).sort((a, b) => b[1] - a[1])[0][0];
    const w = { cages: lead === 'cages' ? 1 : 0, cells: lead === 'cells' ? 1 : 0, poly: lead === 'poly' ? 1 : 0 };
    const planes = [];
    const dt = this.distances(t);
    this.cry.families.forEach((f, i) => { for (const n of this.normals[i]) planes.push({ n, d: dt[i], family: i }); });
    // the view direction (the camera is placed at the end): only what faces it needs drawing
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
    this._dir = this.cull ? dir.clone() : null;
    // counting cells, cages are drawn like the blocks: a few at the surface, as copies of one shape
    if (this.o.by === 'cells' && w.cages > 0.003 && v.data) {
      v.group.clear(); v.lineMaterials = [];
      applyLighting(v);
      v.group.add(this.cageCopies(t));
    } else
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
    const centre = this.crystalCentre();
    const extra = new THREE.Group(); extra.position.copy(centre);
    if (w.cells > 0.003) extra.add(this.cellBlocks(shape, planes, w.cells, centre));
    if (w.poly > 0.003) extra.add(this.polyhedron(shape, w.poly));
    v.group.add(extra);
    // frame the crystal, and while unit cells are drawn at least one whole cell
    const cellR = 0.5 * Math.hypot(...[0, 1, 2].map(k => this.cry.cell[0][k] + this.cry.cell[1][k] + this.cry.cell[2][k]));
    const R = w.cells > 0.003 ? Math.max(size / 2, cellR) : size / 2;
    const dist = R / Math.tan((v.camera.fov / 2) * Math.PI / 180) / this.o.fill;
    v.controls.target.copy(centre);
    v.camera.position.copy(centre).add(dir.multiplyScalar(dist));
    v.camera.near = dist / 50; v.camera.far = dist * 50; v.camera.updateProjectionMatrix();
    v.controls.update();
    v.render();
    // the unit cells in the crystal now (counted when growing by cells)
    const cells = this.o.by === 'cells' ? (this.lastCells ?? this.lattice(t, centre).count) : null;
    return { size, cells, weights: w, visibleHeight: 2 * dist * Math.tan((v.camera.fov / 2) * Math.PI / 180) };
  }

  // free the GPU buffers of the frame on screen before drawing the next (clearing the group does
  // not: a long video of a big crystal would hold every frame's buffers). The cage shapes,
  // reused by every frame, stay.
  disposeFrame() {
    const keep = new Set((this._cageShapes || []).map(q => q.geo));
    const seen = new Set();
    this.v.group.traverse(o => {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry && !keep.has(o.geometry) && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
      for (const m of [].concat(o.material || [])) if (!seen.has(m)) { seen.add(m); m.dispose(); }
    });
  }
  cellBlocks(shape, planes, opacity, centre) {
    const cell = this.cry.cell;
    const A = cell.map(r => new THREE.Vector3(...r));
    // the block: the Wigner-Seitz cell, or the parallelepiped (the unit cube mapped to the cell),
    // slightly shrunk so the bricks show
    if (!this._block) {
      let geo;
      if (this.o.blockShape === 'box') {
        geo = new THREE.BoxGeometry(1, 1, 1);
        geo.applyMatrix4(new THREE.Matrix4().makeBasis(A[0], A[1], A[2]));
        geo = geo.toNonIndexed();
      } else geo = wignerSeitz(cell);
      geo.scale(0.92, 0.92, 0.92);
      this._block = { geo, edges: new THREE.EdgesGeometry(geo, 15) };
    }
    const geo = this._block.geo;
    // count every cell; draw those within two cells of a face turned to the camera (the rest
    // are hidden behind them)
    const edge = Math.max(...A.map(a => a.length()));
    const L = this.lattice(this._t ?? 0, centre, { near: 2 * edge, facing: this._dir });
    const offsets = this.latticePoints(L, true);
    this.lastCells = L.count;
    // a nucleus smaller than one cell still shows the cell it sits in
    if (!offsets.length) {
      const Mi = new THREE.Matrix3().set(...[0, 1, 2].flatMap(r => [A[0].getComponent(r), A[1].getComponent(r), A[2].getComponent(r)])).invert();
      const c0 = centre.clone().applyMatrix3(Mi), f = [0, 1, 2].map(k => Math.floor(c0.getComponent(k)) + 0.5);
      offsets.push(new THREE.Vector3().addScaledVector(A[0], f[0]).addScaledVector(A[1], f[1]).addScaledVector(A[2], f[2]).sub(centre));
    }
    if (!L.count) this.lastCells = 0;
    // colour: the face family each block lies under (the face plane it is nearest to going out),
    // so the blocks carry the same colours as the faceted crystal; or one colour
    const byFace = this.o.blockColor !== 'one' && this.o.colors;
    const mat = surface(byFace ? '#ffffff' : this.o.cellColor, { opacity, flatShading: true });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, offsets.length));
    const m = new THREE.Matrix4(), col = new THREE.Color();
    // only the faces the crystal has now (a family whose planes lie outside it is not a face)
    const tot = shape.areaByFamily.reduce((a, b) => a + b, 0) || 1;
    const onShape = planes.filter(p => shape.areaByFamily[p.family] / tot > 1e-4);
    if (onShape.length) planes = onShape;
    const fam = planes.map(p => p.family);
    offsets.forEach((x, idx) => {
      m.makeTranslation(x.x, x.y, x.z); mesh.setMatrixAt(idx, m);
      if (byFace) {
        let best = -Infinity, bi = 0;
        for (let q = 0; q < planes.length; q++) { const s = planes[q].n[0] * x.x + planes[q].n[1] * x.y + planes[q].n[2] * x.z - planes[q].d; if (s > best) { best = s; bi = q; } }
        mesh.setColorAt(idx, col.set(this.o.colors[fam[bi]] || this.o.cellColor));
      }
    });
    mesh.count = offsets.length;
    if (offsets.length > 4000) return mesh;
    // outlines while the blocks are big enough to see them
    const g = new THREE.Group(); g.add(mesh);
    const ep = this._block.edges.attributes.position.array, seg = new Float32Array(ep.length * offsets.length);
    offsets.forEach((x, idx) => { for (let k = 0; k < ep.length; k += 3) { seg[idx * ep.length + k] = ep[k] + x.x; seg[idx * ep.length + k + 1] = ep[k + 1] + x.y; seg[idx * ep.length + k + 2] = ep[k + 2] + x.z; } });
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(seg, 3));
    g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: LOOK.outline, transparent: true, opacity: 0.55 * opacity })));
    return g;
  }

  // the natural tiling's cages inside the crystal: one shape per tile of the cell, drawn as
  // copies at the lattice points near the visible surface (a tile counts when its centre is
  // inside). Outlines while there are few enough to see.
  cageCopies(t) {
    const v = this.v, d = v.data, o = v.opts, g = new THREE.Group();
    // the tiles repeat with the tiling's cell (which can be finer than the crystal's)
    const A = d.cell.map(r => new THREE.Vector3(...r));
    const Mi = new THREE.Matrix3().set(...[0, 1, 2].flatMap(r => [A[0].getComponent(r), A[1].getComponent(r), A[2].getComponent(r)])).invert();
    if (!this._cageShapes) this._cageShapes = d.tiles.map(tile => {
      // the tile about its own centre, as the viewer draws it (shrink, bulge)
      const c = new THREE.Vector3(...tile.center), pos = [], nrm = [], seg = [];
      let r = 0;
      for (const face of tile.faces) {
        const pts = face.map(p => new THREE.Vector3(...p).sub(c).multiplyScalar(o.shrink));
        const fc = pts.reduce((a, b) => a.clone().add(b), new THREE.Vector3()).multiplyScalar(1 / pts.length);
        const fn = new THREE.Vector3();
        for (let k = 0; k < pts.length; k++) fn.add(new THREE.Vector3().subVectors(pts[k], fc).cross(new THREE.Vector3().subVectors(pts[(k + 1) % pts.length], fc)));
        fn.normalize(); if (fn.dot(fc) < 0) fn.negate();
        const span = Math.max(...pts.map(p => p.distanceTo(fc))), apex = fc.clone().add(fn.clone().multiplyScalar(o.bulge * span));
        for (let k = 0; k < pts.length; k++) {
          const a = pts[k], b = pts[(k + 1) % pts.length]; r = Math.max(r, a.length());
          const na = fn.clone().add(new THREE.Vector3().subVectors(a, fc).normalize().multiplyScalar(o.bulge * 3.5)).normalize();
          const nb = fn.clone().add(new THREE.Vector3().subVectors(b, fc).normalize().multiplyScalar(o.bulge * 3.5)).normalize();
          pos.push(apex.x, apex.y, apex.z, a.x, a.y, a.z, b.x, b.y, b.z);
          nrm.push(fn.x, fn.y, fn.z, na.x, na.y, na.z, nb.x, nb.y, nb.z);
          seg.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      // where the tile sits in its cell (fractional, wrapped into the cell)
      const fr = c.clone().applyMatrix3(Mi).toArray().map(x => x - Math.floor(x));
      return { tile, geo, seg, r, f: fr };
    });
    const centre = this.crystalCentre(), mats = new Map();
    const deep = 2.5 * Math.max(...this._cageShapes.map(q => q.r));
    const copies = [];
    for (const q of this._cageShapes) {
      const L = this.lattice(t, centre, { f: q.f, near: deep, facing: this._dir, cell: d.cell });
      copies.push([q, this.latticePoints(L, true)]);
    }
    const total = copies.reduce((n, [, p]) => n + p.length, 0);
    const lines = total <= 3000 ? new Map() : null;
    const m = new THREE.Matrix4();
    for (const [q, pts] of copies) {
      if (!pts.length) continue;
      const type = q.tile.type;
      if (!mats.has(type)) mats.set(type, surface(o.colors[type] || '#cccccc', { side: THREE.DoubleSide, polygonOffset: true }));
      const mesh = new THREE.InstancedMesh(q.geo, mats.get(type), pts.length);
      pts.forEach((p, i) => { m.makeTranslation(p.x + centre.x, p.y + centre.y, p.z + centre.z); mesh.setMatrixAt(i, m); });
      g.add(mesh);
      if (lines) for (const p of pts) {
        const arr = lines.get(type) || (lines.set(type, []), lines.get(type));
        for (let k = 0; k < q.seg.length; k += 3) arr.push(q.seg[k] + p.x + centre.x, q.seg[k + 1] + p.y + centre.y, q.seg[k + 2] + p.z + centre.z);
      }
    }
    // (a crystal of many cages: their outlines would be finer than a pixel, a grey haze)
    if (lines) for (const seg of lines.values()) g.add(v.fatLines(seg, o.edgeWidth));
    return g;
  }

  polyhedron(shape, opacity) {
    const g = new THREE.Group();
    const colors = this.o.colors || this.cry.families.map(() => '#7fb3e6');
    // faces too small to see (a family just touching an edge) would draw as coloured slivers
    const tot = shape.faces.reduce((a, f) => a + f.area, 0) || 1;
    const shown = { ...shape, faces: shape.faces.filter(f => f.area / tot > 1e-4) };
    const { meshes, edges } = shapeFaces(shown, fam => surface(colors[fam], { flatShading: true, side: THREE.DoubleSide, opacity, shine: 0.12 }));
    for (const m of meshes) g.add(m);
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(edges), new THREE.LineBasicMaterial({ color: LOOK.outline, transparent: true, opacity })));
    return g;
  }
}

// A scale bar for a frame: a nice length about a fifth of the frame width, in pixels.
export function scaleBar(visibleHeight, pxHeight, pxWidth) {
  const perPx = visibleHeight / pxHeight;                    // Angstrom per pixel
  const { len, text } = niceLength(perPx * pxWidth * 0.2);
  return { px: len / perPx, text };
}
