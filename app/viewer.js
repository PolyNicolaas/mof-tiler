// mof-tiler viewer: one three.js view that draws every mode (structures, nets side by side,
// natural tilings in the style of 3dt, crystal shapes and surface slabs), with its camera
// (perspective or orthographic, view lock), section plane, depth cues and output framing.
// Scene files come from the engine (format "mof-tiler-scene/1"). The page (app.js) drives it;
// scripts and agents use window.mofTilerAPI, which is built on it.

import * as THREE from './vendor/three.module.js';
import { surface, applyLighting, LOOK, paletteColors } from './look.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { LineSegments2 } from './vendor/LineSegments2.js';
import { LineSegmentsGeometry } from './vendor/LineSegmentsGeometry.js';
import { LineMaterial } from './vendor/LineMaterial.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
import { buildStructure, ATOM_DEFAULTS } from './atomsView.js';
import { buildNet, NET_DEFAULTS } from './netView.js';
import { sceneToPrims } from './vector.js';
import { shapeFaces, balls, sticks } from './meshes.js';
import { PointIndex } from './pointIndex.js';
import { tileFaces } from './tileMesh.js';
import { EffectComposer } from './vendor/post/EffectComposer.js';
import { RenderPass } from './vendor/post/RenderPass.js';
import { GTAOPass } from './vendor/post/GTAOPass.js';
import { OutputPass } from './vendor/post/OutputPass.js';

// A camera that can draw with or without perspective. In orthographic mode the visible
// height at the orbit target is the same as in perspective, so switching keeps the framing;
// OrbitControls and the raycaster read the is*Camera flags and follow along.
class ViewCamera extends THREE.PerspectiveCamera {
  constructor(...a) { super(...a); this.ortho = false; this.targetRef = null; this.left = -1; this.right = 1; this.top = 1; this.bottom = -1; this.shiftX = 0; }
  setOrtho(on) { this.ortho = on; this.isPerspectiveCamera = !on; this.isOrthographicCamera = on; this.updateProjectionMatrix(); }
  updateProjectionMatrix() {
    if (!this.ortho) { super.updateProjectionMatrix(); return this.applyShift(); }
    const dist = this.targetRef ? this.position.distanceTo(this.targetRef) : 10;
    this.top = dist * Math.tan(this.fov * Math.PI / 360); this.bottom = -this.top;
    this.right = this.top * this.aspect; this.left = -this.right;
    const z = this.zoom;
    this.projectionMatrix.makeOrthographic(this.left / z, this.right / z, this.top / z, this.bottom / z, this.near, this.far);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
    this.applyShift();
  }
  // move the picture sideways on screen by shiftX (in -1..1 screen units) without moving the
  // camera: x_clip += shiftX * w_clip, the same for perspective and orthographic projections
  applyShift() {
    if (!this.shiftX) return;
    const e = this.projectionMatrix.elements;
    for (const col of [0, 1, 2, 3]) e[col * 4] += this.shiftX * e[col * 4 + 3];
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
}

export const DEFAULTS = {
  radius: 1.6,          // cluster radius, in units of the largest tile size
  shells: 0,            // if > 0: centre tile plus this many shells of face-sharing neighbours
  cutFront: true,       // drop tiles in front of the centre (relative to the view direction), as the Tiles panel starts
  centerType: 0,        // tile type at the centre of the cluster
  shrink: 0.88,         // tile scale towards its centre (3dt-like gaps)
  bulge: 0.2,          // how much each face bows outwards
  bevel: 0,            // rounded edges and corners (0 sharp; 0.1-0.3 rounded, the poster look; faces then stay flat)
  edgeWidth: 2.0,       // outline width in pixels (colour, finish and lighting: look.js)
  colors: null,         // per-type colours (default: the Look palette)
  hidden: [],           // tile types not drawn
  typeShells: {},       // {type: n}: with shells, draw this type only up to shell n
  clipShape: null,      // [{n:[x,y,z], d}]: draw only tiles whose centre is inside these planes
  hiddenTiles: [],      // individual tiles not drawn, as keys "tile@i,j,k" (tile index and cell shift)
  tileOpacity: 1,       // below 1, tiles are see-through (useful with atoms shown)
  showAtoms: false,     // draw the structure's atoms inside the shown tiles (same crystal frame only)
  atomTiles: 'all',     // which shown tiles get atoms: 'all', 'centre', or a list of tile keys / type indices
  atomMargin: 1.5,      // Å: how far outside a tile's faces its atoms may reach (atomTiles other than 'all')
  outlineColor: null,   // tile rims: null (the Look's outline colour), '#hex', or 'tile' (each tile's colour, darker)
  pack: false,          // one tile of each kind, packed together as one connected piece (overrides shells)
};

// options that belong to one tiling (type indices, tile keys, a cage-crystal shape)
export const PER_TILING = ['colors', 'hidden', 'typeShells', 'clipShape', 'hiddenTiles'];


// an instanced cylinder (a stick) as its two end points and radius, in world space; else null
const _e = new THREE.Vector3();
function stickOf(g, m) {
  if (g.type !== 'CylinderGeometry') return null;
  const P = g.parameters;
  if (!g.boundingBox) g.computeBoundingBox();
  const a = new THREE.Vector3(0, g.boundingBox.min.y, 0).applyMatrix4(m), b = new THREE.Vector3(0, g.boundingBox.max.y, 0).applyMatrix4(m);
  const r = Math.max(P.radiusTop, P.radiusBottom) * _e.setFromMatrixColumn(m, 0).length();
  return { a, b, r };
}

// One side of a window drawn as a channel: from the rim of this tile's (shrunk) face to the
// window's free opening in the shared face, the van der Waals outline found by apertures.js.
// The cross-section turns smoothly from the face's polygon into the opening's shape, and meets
// the other tile's half at the opening with the same slope, so the two read as one neck.
// w: the window; move: from where it was found to this copy; facePts: the face as drawn
// (THREE.Vector3s); acc: {pos, idx} to add to; returns the throat ring (for its rim) or null
const CH_SAMPLES = 72, CH_ROWS = 10, CH_HARMONICS = 10;
function channelHalf(w, move, facePts, acc, mouth = 0.6, bulge = 0) {
  const P = new THREE.Vector3(...w.point).add(move), u = new THREE.Vector3(...w.u), wv = new THREE.Vector3(...w.w), n = new THREE.Vector3(...w.normal);
  const poly = facePts.map(p => { const d = p.clone().sub(P); return [d.dot(u), d.dot(wv), d.dot(n)]; });
  const hA = poly.reduce((a, q) => a + q[2], 0) / poly.length;
  if (!w.radii?.length) return null;
  if (Math.abs(hA) < 0.05) return 'nogap';                            // tiles at full size: no gap to bridge
  const RAYS = w.radii.length, rOpen = [], rFace = [];
  // the opening's outline, smoothed: its first CH_HARMONICS Fourier terms (the overall shape of
  // the van der Waals opening, without the small bumps of single atoms)
  const F = [];
  for (let m = 0; m <= CH_HARMONICS; m++) {
    let a = 0, b = 0;
    for (let j = 0; j < RAYS; j++) { const t = 2 * Math.PI * m * j / RAYS; a += w.radii[j] * Math.cos(t); b += w.radii[j] * Math.sin(t); }
    F.push([a * (m ? 2 : 1) / RAYS, b * (m ? 2 : 1) / RAYS]);
  }
  for (let k = 0; k < CH_SAMPLES; k++) {
    const th0 = 2 * Math.PI * k / CH_SAMPLES;
    rOpen.push(Math.max(0.3, F.reduce((sum, [a, b], m) => sum + a * Math.cos(m * th0) + b * Math.sin(m * th0), 0)));
    // where the ray meets the face's rim
    const th = 2 * Math.PI * k / CH_SAMPLES, dx = Math.cos(th), dy = Math.sin(th);
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length], ex = bx - ax, ey = by - ay;
      const den = dx * ey - dy * ex; if (Math.abs(den) < 1e-12) continue;
      const t = (ax * ey - ay * ex) / den, sP = (ax * dy - ay * dx) / den;
      if (t > 0 && sP >= -1e-6 && sP <= 1 + 1e-6) best = Math.min(best, t);
    }
    if (!isFinite(best)) return null;                                   // the opening lies outside this face
    rFace.push(best);
  }
  // the mouth on the tile: between the opening (mouth 0) and the face's rim (1), on the face as
  // drawn (bowed out by bulge: a cone from the rim to the face's middle)
  const fc = facePts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / facePts.length);
  const span = Math.max(...facePts.map(p => p.distanceTo(fc))), sg = Math.sign(hA);
  const rO = rOpen.map((x, k) => Math.min(x, 0.95 * rFace[k]));
  const rM = rO.map((x, k) => x + (rFace[k] - x) * mouth);
  const hM = rM.map((x, k) => { const off = bulge * span * (1 - x / rFace[k]); return sg * Math.max(Math.abs(hA) - off, 0.15 * Math.abs(hA)); });
  const base = acc.pos.length / 3, throat = [];
  for (let r = 0; r <= CH_ROWS; r++) {
    const s = r / CH_ROWS, g = (1 - Math.cos(Math.PI * s)) / 2;
    for (let k = 0; k < CH_SAMPLES; k++) {
      const th = 2 * Math.PI * k / CH_SAMPLES, rr = rM[k] + (rO[k] - rM[k]) * g, h = hM[k] * (1 - s);
      const q = P.clone().addScaledVector(u, rr * Math.cos(th)).addScaledVector(wv, rr * Math.sin(th)).addScaledVector(n, h);
      acc.pos.push(q.x, q.y, q.z);
      if (r === CH_ROWS) throat.push(q);
    }
  }
  for (let r = 0; r < CH_ROWS; r++) for (let k = 0; k < CH_SAMPLES; k++) {
    const k2 = (k + 1) % CH_SAMPLES, a = base + r * CH_SAMPLES + k, b = base + r * CH_SAMPLES + k2, c = a + CH_SAMPLES, d = b + CH_SAMPLES;
    acc.idx.push(a, b, d, a, d, c);
  }
  return throat;
}

export class Viewer {
  constructor(container) {
    this.container = container;
    this.opts = { ...DEFAULTS };
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new ViewCamera(30, 1, 0.01, 1e5);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.camera.targetRef = this.controls.target;
    this.lock = null;          // {dir, height}: keep the view direction and scale across structures
    this.controls.addEventListener('change', () => { if (this.split) this.followCamera(); this.render(); });
    // soft studio surroundings give the glossy highlights
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.ambient = new THREE.AmbientLight(0xffffff, 0.25);
    this.scene.add(this.ambient);
    this.headlight = new THREE.DirectionalLight(0xffffff, 1.4);
    this.camera.add(this.headlight);
    this.headlight.position.set(0.4, 0.6, 1);
    this.scene.add(this.camera);
    this.group = new THREE.Group();
    this.scene.add(this.group);
    // right-hand panel of the split (net) view: its own scene and a camera that follows the main one
    this.scene2 = new THREE.Scene();
    this.camera2 = new ViewCamera(30, 1, 0.01, 1e5);
    this.ambient2 = new THREE.AmbientLight(0xffffff, 0.25); this.scene2.add(this.ambient2);
    const hl2 = this.hl2 = new THREE.DirectionalLight(0xffffff, 1.4); hl2.position.set(0.4, 0.6, 1);
    this.camera2.add(hl2); this.scene2.add(this.camera2);
    this.group2 = new THREE.Group(); this.scene2.add(this.group2);
    this.split = false;
    this.lineMaterials = [];
    // click (not drag) on an atom -> onPick(atomIndex, event)
    this.raycaster = new THREE.Raycaster();
    let down = null;
    this.renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    this.renderer.domElement.addEventListener('pointerup', e => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || !this.pickables) return;
      const r = this.renderer.domElement.getBoundingClientRect();
      let p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      if (this.split) {
        const right = e.clientX - r.left > r.width / 2;
        const x = ((e.clientX - r.left - (right ? r.width / 2 : 0)) / (r.width / 2)) * 2 - 1;
        this.raycaster.setFromCamera(new THREE.Vector2(x, p.y), right ? this.camera2 : this.camera);
        const hit = this.raycaster.intersectObjects(right ? this.pickables2 : this.pickables, false)[0];
        if (this.onPickVertex) this.onPickVertex(hit ? hit.object.userData.vertexIndex[hit.instanceId] : null, right ? 'ideal' : 'crystal', e);
        return;
      }
      this.raycaster.setFromCamera(p, this.camera);
      const hit = this.raycaster.intersectObjects(this.pickables, false)[0];
      if (this.mode === 'tiling') { if (this.onPickTile) this.onPickTile(hit ? hit.object.userData.tileKeys[hit.faceIndex] : null, e); }
      else if (this.mode === 'crystal') { if (this.onPickFace) this.onPickFace(hit ? hit.object.userData.family : null, e); }
      else if (this.onPick) this.onPick(hit ? hit.object.userData.atomIndex[hit.instanceId] : null, e);
    });
    // double-click: turn about the point under the cursor (on empty space: about the drawing's middle)
    this.renderer.domElement.addEventListener('dblclick', e => {
      const r = this.renderer.domElement.getBoundingClientRect();
      const half = this.split ? r.width / 2 : r.width, right = this.split && e.clientX - r.left > half;
      const x = ((e.clientX - r.left - (right ? half : 0)) / half) * 2 - 1, y = -((e.clientY - r.top) / r.height) * 2 + 1;
      this.raycaster.setFromCamera(new THREE.Vector2(x, y), right ? this.camera2 : this.camera);
      // on an atom of the structure: onDoublePick(atomIndex) (selects every atom of its element)
      if (this.mode === 'structure' && this.onDoublePick && this.pickables) {
        const ah = this.raycaster.intersectObjects(this.pickables, false)[0];
        if (ah && ah.object.userData.atomIndex) { this.onDoublePick(ah.object.userData.atomIndex[ah.instanceId], e); return; }
      }
      const objs = []; (right ? this.group2 : this.group).traverse(o => { if (o.isMesh && o.visible) objs.push(o); });
      const hit = this.raycaster.intersectObjects(objs, false)[0];
      // an atom (an instance of a sphere) is turned about at its centre, anything else where it was hit
      let at = hit?.point;
      if (hit?.object.isInstancedMesh && hit.instanceId != null && hit.object.geometry.type === 'SphereGeometry') {
        const m = new THREE.Matrix4(); hit.object.getMatrixAt(hit.instanceId, m); m.premultiply(hit.object.matrixWorld);
        at = new THREE.Vector3().setFromMatrixPosition(m);
      }
      if (at && !right) this.rotateAbout(at); else this.centreRotation();
    });
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
  }

  // ---------------------------------------------------------------- centre of rotation
  // Turn about this point from now on: the view moves (without turning or zooming) so the point
  // is in the middle, and dragging rotates about it.
  rotateAbout(point) {
    const p = point.clone ? point.clone() : new THREE.Vector3(...point);
    const d = p.clone().sub(this.controls.target);
    this.camera.position.add(d); this.controls.target.copy(p);
    this.controls.update();
    if (this.split) this.followCamera();
    this.render();
    if (this.onCentre) this.onCentre(p);
  }
  // the middle of what is drawn (the centre of its bounding box), or null when nothing is
  drawingCentre() {
    const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity), e = new THREE.Vector3();
    let any = false;
    this.eachDrawnPoint((q, r) => { e.set(r, r, r); lo.min(q.clone().sub(e)); hi.max(q.clone().add(e)); any = true; });
    return any ? lo.add(hi).multiplyScalar(0.5) : null;
  }
  centreRotation() { const c = this.drawingCentre(); if (c) this.rotateAbout(c); return c; }

  // a panel covering the left `px` pixels of the view: draw the picture centred in what is left
  // (on screen only; saved pictures and videos are centred in their own frame)
  setCovered(px = 0) { this.coveredPx = px; this.resize(); }
  // the same for a panel over the right edge (the tile shelf)
  setCoveredRight(px = 0) { if ((this.coveredRightPx || 0) === px) return; this.coveredRightPx = px; this.resize(); }
  coverShift(w) { return ((this.coveredPx || 0) - (this.coveredRightPx || 0)) / w; }
  // back to one view after the two nets side by side: the camera gets the full width again
  leaveSplit() {
    if (!this.split) return;
    this.split = false;
    const w = this.container.clientWidth || 800, h = this.container.clientHeight || 800;
    this.camera.aspect = w / h; this.camera.shiftX = this.exporting ? 0 : this.coverShift(w); this.camera.updateProjectionMatrix();
  }
  resize() {
    const w = this.container.clientWidth || 800, h = this.container.clientHeight || 800;
    this.renderer.setSize(w, h, false);
    this.camera.shiftX = this.split || this.exporting ? 0 : this.coverShift(w);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    for (const m of this.lineMaterials) m.resolution.set(w, h);
    this.render();
  }

  // a new tiling: its own colours, hidden types and tiles start fresh (overrides: e.g. saved hiddenTiles)
  load(data, overrides = {}) {
    this.data = data;
    this.viewDir = new THREE.Vector3(0, 0, 1);
    for (const k of PER_TILING) this.opts[k] = structuredClone(DEFAULTS[k]);
    this.opts.colors = paletteColors(data.types.length);
    Object.assign(this.opts, overrides);
    this.build(true);
  }

  set(options) {
    Object.assign(this.opts, options);
    this.build(false);
  }

  // all tile instances whose centres are within the cluster radius
  clusterInstances() {
    const d = this.data, o = this.opts;
    const A = d.cell.map(v => new THREE.Vector3(...v));
    const shiftVec = (i, j, k) => A[0].clone().multiplyScalar(i).add(A[1].clone().multiplyScalar(j)).add(A[2].clone().multiplyScalar(k));
    const tileSize = t => {
      const c = new THREE.Vector3(...t.center); let r = 0;
      for (const f of t.faces) for (const p of f) r = Math.max(r, c.distanceTo(new THREE.Vector3(...p)));
      return r;
    };
    const sizes = d.tiles.map(tileSize);
    const maxSize = Math.max(...sizes);
    // centre: the tile of the chosen type nearest the cell origin
    const ofType = d.tiles.map((t, i) => i).filter(i => d.tiles[i].type === o.centerType);
    const ci = (ofType.length ? ofType : [0]).reduce((a, b) =>
      new THREE.Vector3(...d.tiles[a].center).length() <= new THREE.Vector3(...d.tiles[b].center).length() ? a : b);
    const center = new THREE.Vector3(...d.tiles[ci].center);
    // with shells, reach far enough for them (neighbouring tile centres are < ~1.5 sizes apart)
    const reach = o.pack ? d.types.length + 1 : o.shells;
    const R = Math.max(o.radius * maxSize * 2, reach > 0 ? maxSize * (1.5 * reach + 1) : 0);
    const n = A.map(a => Math.ceil(R / a.length()) + 1);
    const out = [];
    for (let i = -n[0]; i <= n[0]; i++) for (let j = -n[1]; j <= n[1]; j++) for (let k = -n[2]; k <= n[2]; k++) {
      const s = shiftVec(i, j, k);
      d.tiles.forEach((t, idx) => {
        const c = new THREE.Vector3(...t.center).add(s);
        if (c.distanceTo(center) <= R) out.push({ tile: t, idx, shift: s, ijk: [i, j, k], key: `${idx}@${i},${j},${k}`, dist: c.distanceTo(center) });
      });
    }
    let sel = out;
    if (o.clipShape) {
      // keep tiles whose centre lies inside a convex shape: planes n.(x - centre) <= d
      const P = o.clipShape.map(p => ({ n: new THREE.Vector3(...p.n), d: p.d }));
      sel = sel.filter(inst => {
        const x = new THREE.Vector3(...inst.tile.center).add(inst.shift).sub(center);
        return P.every(p => p.n.dot(x) <= p.d);
      });
    }
    // face-sharing neighbours, found through matching face centroids (within 0.01 A)
    const cen = (face, s) => face.reduce((a, p) => a.add(new THREE.Vector3(...p)), new THREE.Vector3()).multiplyScalar(1 / face.length).add(s).toArray();
    let faces = null;
    const neighbours = i => {
      if (!faces) { faces = new PointIndex(0.02, 0.01); out.forEach((inst, k) => inst.tile.faces.forEach(f => faces.add(cen(f, inst.shift), k))); }
      return [...new Set(out[i].tile.faces.flatMap(f => faces.get(cen(f, out[i].shift))))].filter(j => j !== i);
    };
    const start = out.reduce((best, inst, i) => inst.dist < out[best].dist ? i : best, 0);
    if (o.pack) {
      // one tile of each kind (not hidden), joined face to face: from the centre tile, add the
      // nearest tile of a missing kind (through as few other tiles as possible), until every
      // kind is there. Ties go to the tile nearer the centre, so the piece stays compact.
      const want = new Set(d.types.map((_, i) => i).filter(i => !o.hidden.includes(i)));
      const chosen = [start], inSet = new Set([start]), have = new Set([out[start].tile.type]);
      while ([...want].some(t => !have.has(t))) {
        // breadth-first from the piece, a ring of neighbours at a time; in the first ring with a
        // missing kind, take the tile touching the piece on most faces (then the nearest)
        const prev = new Map(chosen.map(i => [i, -1]));
        let ring = [...chosen], found = -1;
        while (ring.length && found < 0) {
          const next = [];
          for (const u of ring) for (const w of neighbours(u)) if (!prev.has(w)) { prev.set(w, u); next.push(w); }
          const cands = next.filter(w => want.has(out[w].tile.type) && !have.has(out[w].tile.type));
          if (cands.length) {
            const touch = w => neighbours(w).filter(j => inSet.has(j)).length;
            found = cands.sort((a, b) => touch(b) - touch(a) || out[a].dist - out[b].dist)[0];
          }
          ring = next;
        }
        if (found < 0) break;
        const path = [];
        for (let x = found; !inSet.has(x); x = prev.get(x)) path.unshift(x);
        for (const x of path) { chosen.push(x); inSet.add(x); have.add(out[x].tile.type); }
      }
      sel = chosen.map((i, k) => ({ ...out[i], shell: k === 0 ? 0 : 1 }));
      this.packMissing = [...want].filter(t => !have.has(t));
    } else if (o.shells > 0) {
      const shell = new Map([[start, 0]]);
      let frontier = [start];
      for (let d = 1; d <= o.shells; d++) {
        const next = [];
        for (const i of frontier) for (const j of neighbours(i))
          if (!shell.has(j)) { shell.set(j, d); next.push(j); }
        frontier = next;
      }
      // typeShells: {type: last shell} keeps a tile type only up to that shell, for
      // 'onion' figures (small cages near the centre, large cages further out)
      const ts = o.typeShells || {};
      sel = [...shell.entries()].filter(([i, d]) => !(out[i].tile.type in ts) || d <= ts[out[i].tile.type])
        .map(([i, d]) => ({ ...out[i], shell: d }));
    }
    if (this.section) {
      // section: drop whole tiles whose centre is on the removed side of the plane
      const { n, p } = this.section;
      sel = sel.filter(inst => new THREE.Vector3(...inst.tile.center).add(inst.shift).sub(p).dot(n) <= 0);
    }
    // the cut faces the camera: the locked direction when the view is locked, else the view's
    const cutDir = this.lock && !this.explicitView ? this.lock.dir : this.viewDir;
    if (o.cutFront && cutDir && !o.pack) {
      sel = sel.filter(inst => inst.dist < 1e-6 ||
        new THREE.Vector3(...inst.tile.center).add(inst.shift).sub(center).dot(cutDir) <= 1e-6);
    }
    return { out: sel, center, R };
  }

  build(resetCamera) {
    if (!this.data) return;
    const o = this.opts;
    this.group.clear();
    this.lineMaterials = [];
    this.mode = 'tiling'; this.leaveSplit();
    const { out, center, R } = this.clusterInstances();
    const meshesByType = new Map(), linesByType = new Map();
    const hiddenTiles = new Set(o.hiddenTiles);
    this.shownTiles = [];
    const selPos = [];
    for (const inst of out) {
      const { tile, shift, key } = inst;
      if (o.hidden.includes(tile.type) || hiddenTiles.has(key)) continue;
      this.shownTiles.push(inst);
      const { c, pos, nrm, seg, polys } = tileFaces(tile, shift, o.shrink, o.bulge, o.bevel || 0);
      if (!meshesByType.has(tile.type)) { meshesByType.set(tile.type, { pos: [], nrm: [], keys: [], polys: [] }); linesByType.set(tile.type, []); }
      const m = meshesByType.get(tile.type);
      for (let t = 0; t < pos.length / 9; t++) m.keys.push(key);
      for (let q = 0; q < pos.length; q++) m.pos.push(pos[q]);
      for (let q = 0; q < nrm.length; q++) m.nrm.push(nrm[q]);
      for (const P of polys) m.polys.push(P);
      if (this.selectedTiles && this.selectedTiles.has(key)) {
        // a slightly larger copy of the tile, drawn on top in the accent colour
        for (let q = 0; q < pos.length; q += 3) {
          const p = new THREE.Vector3(pos[q], pos[q + 1], pos[q + 2]).sub(c).multiplyScalar(1.03).add(c);
          selPos.push(p.x, p.y, p.z);
        }
      }
      linesByType.get(tile.type).push(...seg);
    }
    this.pickables = [];
    for (const [type, m] of meshesByType) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(m.nrm, 3));
      const mat = surface(o.colors[type] || '#cccccc', { side: THREE.DoubleSide, polygonOffset: true, opacity: o.tileOpacity });
      const mesh = new THREE.Mesh(g, mat);
      mesh.userData.tileKeys = m.keys;
      mesh.userData.polys = m.polys;
      this.group.add(mesh); this.pickables.push(mesh);
      // outlines fade faster than see-through tiles, or they dominate a fading cluster
      const lineOp = o.tileOpacity < 0.999 ? Math.pow(o.tileOpacity, 2) : 1;
      // the rim: the Look's outline colour, one colour of the tiles' own, or each tile's colour, darker
      const rim = o.outlineColor === 'tile' ? '#' + new THREE.Color(o.colors[type] || '#cccccc').multiplyScalar(0.55).getHexString() : o.outlineColor || LOOK.outline;
      mesh.userData.outline = { color: rim, width: o.edgeWidth, opacity: lineOp };
      if (o.edgeWidth > 0 && linesByType.get(type).length) this.group.add(this.fatLines(linesByType.get(type), o.edgeWidth, lineOp, rim));
    }
    if (o.showAtoms && this.structure && this.shownTiles.length) {
      // atoms of the structure inside the shown tiles' region (bounding sphere, and the front cut)
      const st = this.structure;
      let fit = 0;
      for (const { tile, shift } of this.shownTiles) for (const f of tile.faces) for (const p of f)
        fit = Math.max(fit, new THREE.Vector3(...p).add(shift).distanceTo(center));
      const M = new THREE.Matrix3().set(...st.cell.flat()).invert();
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) {
        const f = center.clone().add(new THREE.Vector3(dx, dy, dz).multiplyScalar(fit)).applyMatrix3(M).toArray();
        f.forEach((x, d) => { lo[d] = Math.min(lo[d], x); hi[d] = Math.max(hi[d], x); });
      }
      const origin = lo.map(Math.floor), repeat = hi.map((x, d) => Math.ceil(x) - origin[d]);
      // the front cut takes atoms away only when there are tiles in front to cut (not for one cage)
      const dir = this.shownTiles.length > 1 ? (this.lock && !this.explicitView ? this.lock.dir : this.viewDir) : null;
      // the full-size tiles' reach (not the shrunk drawing): metal nodes sit on the tiles' corners
      const inTiles = this.atomTileTest(o.atomTiles);
      const clip = p => p.distanceTo(center) <= fit + 1.5 && (!o.cutFront || !dir || p.clone().sub(center).dot(dir) <= 1) && this.keeps(p) && (!inTiles || inTiles(p));
      const ao = { ...ATOM_DEFAULTS, ...o, ...(this.atomOpts || {}), origin, repeat, showCell: false, clip };
      this.group.add(buildStructure(st, ao).group);
    }
    if (this.apertures && this.shownTiles.length) this.group.add(this.apertureGroup(this.apertures));
    if (selPos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(selPos, 3));
      this.group.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ffb000', transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide })));
    }
    applyLighting(this);
    if (resetCamera) {
      // frame the tiles actually shown
      let fit = 0;
      for (const { tile, shift } of out) for (const f of tile.faces) for (const p of f)
        fit = Math.max(fit, new THREE.Vector3(...p).add(shift).distanceTo(center));
      this.frame(center, Math.min(R, fit || R) * o.shrink, this.viewDir || [0, 0, 1], 1.05);
    }
    this.render();
    if (this.onBuilt) this.onBuilt();
  }

  // atoms only in some of the shown tiles: a test for a point being inside one of them (each
  // tile as the planes of its faces, widened by atomMargin (1.5 A) so the nodes on its corners stay), or null
  atomTileTest(sel) {
    if (!sel || sel === 'all') return null;
    const want = sel === 'centre' ? this.shownTiles.filter(t => t.dist < 1e-6)
      : this.shownTiles.filter(t => sel.includes(t.key) || sel.includes(t.tile.type));
    const hulls = want.map(({ tile, shift }) => {
      const c = new THREE.Vector3(...tile.center).add(shift);
      return tile.faces.map(f => {
        const fc = f.reduce((a, p) => a.add(new THREE.Vector3(...p)), new THREE.Vector3()).multiplyScalar(1 / f.length).add(shift);
        let n = new THREE.Vector3();
        for (let i = 0; i < f.length; i++) { const p = new THREE.Vector3(...f[i]), q = new THREE.Vector3(...f[(i + 1) % f.length]); n.add(new THREE.Vector3((p.y - q.y) * (p.z + q.z), (p.z - q.z) * (p.x + q.x), (p.x - q.x) * (p.y + q.y))); }
        n.normalize(); if (n.dot(fc.clone().sub(c)) < 0) n.negate();
        return { n, fc };
      });
    });
    const m = this.opts.atomMargin ?? 1.5;
    return p => hulls.some(h => h.every(({ n, fc }) => n.dot(p.clone().sub(fc)) <= m));
  }

  // ---------------------------------------------------------------- apertures
  // The windows between the shown tiles (apertures.js), each drawn as its free opening: the
  // outline in the shared face out to the atoms' surfaces, filled, coloured by kind. With necks,
  // each window is lofted out to the pore sphere of the tiles on both sides (or a point at the
  // tile's centre), and those pores are drawn too, so pores and windows read as one void network.
  // ap: {windowAt(centroid), kinds, colors, opacity, necks, hidden (kind indices), tilePore, poreColor}
  apertureGroup(ap) {
    const g = new THREE.Group(); g.userData.apertures = true;
    const fills = new Map(), lofts = new Map(), rims = new Map(), pores = new Map(), chans = new Map();
    const push = (m, k, ...xs) => { if (!m.has(k)) m.set(k, []); m.get(k).push(...xs); };
    const hidden = new Set(ap.hidden || []);
    const col = k => ap.colors[k % ap.colors.length];
    // with more than one tile shown, only the windows between shown tiles (not the outer faces,
    // whose other cage is not drawn), unless ap.outer
    const wcen = (f, shift) => f.reduce((a, p) => a.add(new THREE.Vector3(...p)), new THREE.Vector3()).multiplyScalar(1 / f.length).add(shift).toArray();
    const shownFaces = new PointIndex(0.02, 0.01);
    for (const { tile, shift } of this.shownTiles) for (const f of tile.faces) shownFaces.add(wcen(f, shift), 1);
    const drawnWindows = new PointIndex(0.02, 0.01);
    const onlyShared = this.shownTiles.length > 1 && !ap.outer;
    for (const { tile, shift } of this.shownTiles) {
      const ti = this.data.tiles.indexOf(tile);
      for (const f of tile.faces) {
        const c = f.reduce((a, p) => a.add(new THREE.Vector3(...p)), new THREE.Vector3()).multiplyScalar(1 / f.length);
        const w = ap.windowAt(c.toArray());
        if (!w || !w.outline.length || hidden.has(w.kind)) continue;
        if (onlyShared && shownFaces.get(wcen(f, shift)).length < 2) continue;
        // the window was found on one copy of this face: move it here
        const move = c.clone().sub(new THREE.Vector3(...w.center)).add(shift);
        const pt = new THREE.Vector3(...w.point).add(move), ring = w.outline.map(p => new THREE.Vector3(...p).add(move));
        if (ap.style !== 'opening') {
          // a channel from this tile's face to the opening; the other tile draws its half
          const tc = new THREE.Vector3(...tile.center).add(shift);
          const facePts = f.map(p => new THREE.Vector3(...p).add(shift).sub(tc).multiplyScalar(this.opts.shrink).add(tc));
          if (!chans.has(w.kind)) chans.set(w.kind, { pos: [], idx: [] });
          const throat = channelHalf(w, move, facePts, chans.get(w.kind), ap.mouth ?? 0.6, this.opts.bulge);
          if (throat === 'nogap' && !drawnWindows.get(pt.toArray()).length) {
            // no gap between the tiles: the opening itself, flat in the face
            drawnWindows.add(pt.toArray(), 1);
            for (let i = 0; i < ring.length; i++) {
              const a = ring[i], b = ring[(i + 1) % ring.length];
              push(fills, w.kind, pt.x, pt.y, pt.z, a.x, a.y, a.z, b.x, b.y, b.z); push(rims, w.kind, a.x, a.y, a.z, b.x, b.y, b.z);
            }
          } else if (Array.isArray(throat) && !drawnWindows.get(pt.toArray()).length) {
            drawnWindows.add(pt.toArray(), 1);
            for (let i = 0; i < throat.length; i++) { const a = throat[i], b = throat[(i + 1) % throat.length]; push(rims, w.kind, a.x, a.y, a.z, b.x, b.y, b.z); }
          }
        } else if (!drawnWindows.get(pt.toArray()).length) {
          drawnWindows.add(pt.toArray(), 1);
          for (let i = 0; i < ring.length; i++) {
            const a = ring[i], b = ring[(i + 1) % ring.length];
            push(fills, w.kind, pt.x, pt.y, pt.z, a.x, a.y, a.z, b.x, b.y, b.z);
            push(rims, w.kind, a.x, a.y, a.z, b.x, b.y, b.z);
          }
        }
        // a cage with no pore inside gets no necks (they would meet in a point at its centre)
        if (ap.necks && ap.tilePore?.[ti]) {
          // loft: the window outline, out to the tile's pore sphere along the line to its centre
          const tp = ap.tilePore[ti];
          const pc = new THREE.Vector3(...tile.center).add(shift).add(tp ? new THREE.Vector3(...tp.offset) : new THREE.Vector3());
          const rp = tp ? tp.r : 0;
          if (tp) pores.set(pc.toArray().map(x => Math.round(x * 100)).join(','), [pc, rp]);
          // the loft starts from the opening without its cusps, which would make spikes
          const start = w.smooth.map(p => new THREE.Vector3(...p).add(move));
          const end = start.map(p => { const d = p.clone().sub(pc); return pc.clone().add(d.setLength(Math.min(rp, d.length()))); });
          const N = 6, rows = [];
          for (let s = 0; s <= N; s++) rows.push(start.map((p, i) => p.clone().lerp(end[i], s / N)));
          // the neck's colour: its window's (default), its pore's, or one colour
          const pk = tp ? Math.max(0, (ap.poreKinds || []).findIndex(K => Math.abs(K.d - 2 * rp) < 0.4)) : 0;
          const nc = ap.neckColor === 'pore' && tp ? (ap.poreColors || ['#f5b700'])[pk % (ap.poreColors || ['#f5b700']).length]
            : ap.neckColor && ap.neckColor.startsWith('#') ? ap.neckColor : col(w.kind);
          for (let s = 0; s < N; s++) for (let i = 0; i < start.length; i++) {
            const j = (i + 1) % start.length, a = rows[s][i], b = rows[s][j], cc = rows[s + 1][j], d = rows[s + 1][i];
            push(lofts, nc, a.x, a.y, a.z, b.x, b.y, b.z, cc.x, cc.y, cc.z, a.x, a.y, a.z, cc.x, cc.y, cc.z, d.x, d.y, d.z);
          }
        }
      }
    }
    const mesh = (pos, color, opacity) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
      // see-through glossy surfaces keep their reflections at full strength, which turns a
      // window seen face-on white: windows get a soft, unvarnished finish
      const m = surface(color, { side: THREE.DoubleSide, opacity, polygonOffset: true });
      if ('clearcoat' in m) Object.assign(m, { clearcoat: 0, roughness: 0.85, envMapIntensity: 0.15 });
      return new THREE.Mesh(geo, m);
    };
    // with necks, the necks carry the picture: the window fills step back to a see-through film
    for (const [k, pos] of fills) g.add(mesh(pos, col(k), ap.necks ? Math.min(ap.opacity, 0.3) : ap.opacity));
    for (const [c, pos] of lofts) g.add(mesh(pos, c, Math.min(ap.opacity, 0.6)));
    for (const [k, { pos, idx }] of chans) {
      if (!pos.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      // necks step back to a see-through film, so the necks to the pores show through
      const m = surface(col(k), { side: THREE.DoubleSide, opacity: ap.necks ? Math.min(ap.opacity, 0.35) : ap.opacity, polygonOffset: true });
      g.add(new THREE.Mesh(geo, m));
    }
    for (const [k, seg] of rims) g.add(this.fatLines(seg, Math.max(1, this.opts.edgeWidth * 0.75), 1, new THREE.Color(col(k)).multiplyScalar(0.55)));
    // the pores, coloured and hidden as in Pores (kinds by diameter)
    const byKind = new Map();
    for (const [p, r] of pores.values()) {
      const k = Math.max(0, (ap.poreKinds || []).findIndex(K => Math.abs(K.d - 2 * r) < 0.4));
      if ((ap.poreHidden || []).includes(k)) continue;
      if (!byKind.has(k)) byKind.set(k, []); byKind.get(k).push([p, r]);
    }
    for (const [k, list] of byKind) g.add(balls(list.map(([p, r]) => [p, r * (ap.poreSize ?? 1)]), surface((ap.poreColors || ['#f5b700'])[k % (ap.poreColors || ['#f5b700']).length], { opacity: ap.poreOpacity ?? 0.25 })));
    g.userData.poreKinds = [...byKind.keys()]; g.userData.windowKinds = [...new Set([...fills.keys(), ...[...chans].filter(([, c]) => c.pos.length).map(([k]) => k)])];
    return g;
  }

  // ---------------------------------------------------------------- structures
  showStructure(st, options = {}, selection = new Set(), resetCamera = false) {
    this.mode = 'structure'; this.leaveSplit();
    this.structure = st;
    this.atomOpts = { ...ATOM_DEFAULTS, ...(this.atomOpts || {}), ...options };
    this.group.clear();
    this.lineMaterials = [];
    const o = { ...this.opts, ...this.atomOpts };
    if (this.section) { const c0 = o.clip; o.clip = p => (!c0 || c0(p)) && this.keeps(p); }
    const { group, pickables, center, radius } = buildStructure(st, o, selection);
    this.group.add(group);
    this.pickables = pickables;
    applyLighting(this);
    // 'keep': refit for new content (more cells) but keep the direction you are looking from
    if (resetCamera) {
      const dir = resetCamera === 'keep' ? this.camera.position.clone().sub(this.controls.target).normalize().toArray() : [0.3, 0.2, 1];
      this.frame(center, radius, dir, 1.1);
      if (resetCamera === 'keep') this.fitTight();
    }
    this.render();
  }

  // view down a cell direction, e.g. [1,1,1]
  viewAlong(dir) {
    const d = this.mode === 'structure' ? { cell: this.structure.cellRows() }
      : this.mode === 'net' ? this.nets.crystal : this.data;
    const A = d.cell.map(v => new THREE.Vector3(...v));
    const v = A[0].clone().multiplyScalar(dir[0]).add(A[1].clone().multiplyScalar(dir[1])).add(A[2].clone().multiplyScalar(dir[2])).normalize();
    this.viewDir = v.clone();
    this.explicitView = true;
    if (this.mode === 'net') { this.showNets(this.nets, {}, true); return; }
    if (this.mode === 'structure') {
      const dist = this.camera.position.distanceTo(this.controls.target);
      this.camera.position.copy(this.controls.target).add(v.multiplyScalar(dist));
      this.controls.update(); this.applyLock(); this.applyUp(); this.fitTight(); this.render();
    } else this.build(true);
  }

  // look at the centre tile along one of its own axes:
  //   'vertex' -> towards the vertex where the most large faces meet (e.g. a 3-fold axis)
  //   'face'   -> straight at its largest face
  //   'antiface' -> from the side opposite its largest face
  viewTileAxis(kind = 'vertex', which = 0) {
    const d = this.data, o = this.opts;
    const tiles = d.tiles.filter(t => t.type === o.centerType);
    const t = tiles.reduce((a, b) => new THREE.Vector3(...a.center).length() <= new THREE.Vector3(...b.center).length() ? a : b);
    const c = new THREE.Vector3(...t.center);
    const big = Math.max(...t.faces.map(f => f.length));
    let cands = [];
    if (kind === 'face' || kind === 'antiface') {
      for (const f of t.faces) if (f.length === big)
        cands.push(f.reduce((a, p) => a.add(new THREE.Vector3(...p)), new THREE.Vector3()).multiplyScalar(1 / f.length));
    } else {
      // a true rotation axis of the centre tile, through a vertex, face centre or edge
      // midpoint: the tile must map onto itself under rotation by 360/k degrees.
      // 3-fold axes are preferred (the classic view), then the highest order.
      const verts = [];
      const seen = new Set();
      for (const f of t.faces) for (const p of f) {
        const k = p.map(x => Math.round(x * 1000)).join(',');
        if (!seen.has(k)) { seen.add(k); verts.push(new THREE.Vector3(...p).sub(c)); }
      }
      const scale = Math.max(...verts.map(v => v.length()));
      const tol = 1e-3 * scale;
      const maps = (axis, k) => {
        const q = new THREE.Quaternion().setFromAxisAngle(axis, 2 * Math.PI / k);
        return verts.every(v => { const w = v.clone().applyQuaternion(q); return verts.some(u => u.distanceToSquared(w) < tol * tol); });
      };
      const dirs = [...verts];
      for (const f of t.faces) {
        dirs.push(f.reduce((a, p) => a.add(new THREE.Vector3(...p)), new THREE.Vector3()).multiplyScalar(1 / f.length).sub(c));
        for (let i = 0; i < f.length; i++)
          dirs.push(new THREE.Vector3(...f[i]).add(new THREE.Vector3(...f[(i + 1) % f.length])).multiplyScalar(0.5).sub(c));
      }
      // 'vertex': a 3-fold axis if there is one, else the highest order; 'twofold', 'threefold',
      // 'fourfold', 'sixfold': an axis of that order (the highest order if the tile has none)
      const want = { twofold: 2, threefold: 3, fourfold: 4, sixfold: 6 }[kind];
      let best = null;
      for (const d of dirs) {
        if (d.length() < tol) continue;
        const axis = d.clone().normalize();
        const order = [6, 4, 3, 2].find(k => maps(axis, k)) || 1;
        const rank = want ? (order === want ? 100 : order) : (order === 3 ? 10 : order);
        if (!best || rank > best.rank) best = { rank, axis };
      }
      cands = best ? [best.axis.clone().multiplyScalar(scale).add(c)] : [c.clone().add(new THREE.Vector3(0, 0, 1))];
    }
    const v = cands[which % cands.length].clone().sub(c).normalize();
    if (kind === 'antiface') v.negate();
    this.viewDir = v; this.explicitView = true;
    this.build(true);
  }

  // ---------------------------------------------------------------- any prepared group
  // dir: camera direction (from the target); radius: bounding radius to frame
  showGroup(group, { dir = [0, 0.6, 1], radius = 10, resetCamera = true } = {}) {
    this.mode = 'crystal'; this.leaveSplit();
    this.group.clear(); this.lineMaterials = [];
    this.group.add(group);
    applyLighting(this);
    if (resetCamera) this.frame(new THREE.Vector3(), radius, dir, 1.1);
    this.render();
  }

  // ---------------------------------------------------------------- crystal shape
  // shape: from morphology.wulffShape; colors: per family; opts: {edgeWidth, edgeColor,
  // material, view: [x,y,z] Cartesian view direction}
  showCrystal(shape, colors, opts = {}, resetCamera = false) {
    this.mode = 'crystal'; this.leaveSplit();
    this.group.clear(); this.lineMaterials = [];
    const o = { ...this.opts, ...opts };
    const { meshes, edges } = shapeFaces(shape, fam => colors[fam] === null ? null : surface(colors[fam] || '#cccccc', { side: THREE.DoubleSide, flatShading: true, polygonOffset: true, shine: 0.12 }));
    for (const mesh of meshes) { mesh.userData.outline = { color: LOOK.outline, width: o.edgeWidth }; this.group.add(mesh); }
    if (edges.length) this.group.add(this.fatLines(edges.flatMap(p => [p.x, p.y, p.z]), o.edgeWidth));
    if (opts.extra) this.group.add(opts.extra);
    this.pickables = meshes;                      // click a face: its family (onPickFace)
    applyLighting(this);
    if (this.faceHighlight != null) this.highlightFamily(this.faceHighlight);
    if (resetCamera) this.frame(new THREE.Vector3(), Math.max(1e-9, ...shape.vertices.map(v => v.length())), opts.view || [1, 0.8, 1.6], 1.12);
    this.render();
  }

  // one face family stands out: its faces keep their colour and get a glow, the others fade
  // (null: all as drawn). Kept across redraws until cleared.
  highlightFamily(fam) {
    this.faceHighlight = fam;
    this.group.traverse(o => {
      if (!o.isMesh || o.userData.family === undefined) return;
      const m = o.material;
      if (m.userData.base === undefined) m.userData.base = { opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite, emissive: m.emissive?.getHex() ?? 0 };
      const b = m.userData.base, on = fam == null || o.userData.family === fam;
      m.opacity = on ? b.opacity : 0.22; m.transparent = on ? b.transparent : true; m.depthWrite = on ? b.depthWrite : false;
      if (m.emissive) m.emissive.setHex(fam != null && on ? 0x2a2a2a : b.emissive);
      o.renderOrder = fam != null && !on ? 1 : 0;
      m.needsUpdate = true;
    });
    this.render();
  }

  // ---------------------------------------------------------------- nets, side by side
  // left: the net as found in the structure (optionally with its atoms, faded); right: the reference drawing
  showNets(nets, options = {}, resetCamera = false) {
    this.mode = 'net'; this.split = true; this.nets = nets;
    this.netOpts = { ...NET_DEFAULTS, ...(this.netOpts || {}), ...options };
    const o = this.netOpts;
    this.group.clear(); this.group2.clear(); this.lineMaterials = [];
    const left = buildNet(nets.crystal, o);
    // a different graph has its own cell: draw one cell of it rather than the structure's repeats
    const right = buildNet(nets.ideal, { ...o, highlight: nets.same_graph ? o.highlight : null, repeat: nets.same_graph ? o.repeat : [1, 1, 1] });
    this.group.add(left.group); this.group2.add(right.group);
    this.pickables = left.pickables; this.pickables2 = right.pickables;
    if (o.showAtoms && this.structure) {
      const st = this.structure;
      this.group.add(buildStructure(st, { ...ATOM_DEFAULTS, ...(this.atomOpts || {}), repeat: o.repeat, showCell: false, atomOpacity: o.atomOpacity ?? 0.3 }).group);
    }
    applyLighting(this);
    this.splitFrames = { left, right };
    if (resetCamera) this.frame(left.center, left.radius, this.viewDir || [0.3, 0.2, 1], 1.05);
    this.followCamera();
    this.render();
  }

  // the right-hand camera looks at its net from the same direction, at the same relative distance
  followCamera() {
    const f = this.splitFrames; if (!f) return;
    const dir = this.camera.position.clone().sub(this.controls.target);
    const scale = f.right.radius / f.left.radius;
    this.camera2.position.copy(f.right.center).add(dir.multiplyScalar(scale));
    this.camera2.quaternion.copy(this.camera.quaternion);
    this.camera2.fov = this.camera.fov;
    this.camera2.near = this.camera.near * scale; this.camera2.far = this.camera.far * scale;
    this.camera2.zoom = this.camera.zoom; this.camera2.targetRef = f.right.center;
    if (this.camera2.ortho !== this.camera.ortho) this.camera2.setOrtho(this.camera.ortho);
  }

  // Outlines of constant screen width (positions: flat [x,y,z, x,y,z, ...] pairs). The vector
  // export draws them from the faces' outline data instead (vectorSkip).
  fatLines(positions, width, opacity = 1, color = null) {
    const w = this.container.clientWidth || 800, h = this.container.clientHeight || 800, see = opacity < 0.999;
    const lm = new LineMaterial({ color: color ?? LOOK.outline, linewidth: width, resolution: new THREE.Vector2(w, h), transparent: see, opacity, depthWrite: !see });
    this.lineMaterials.push(lm);
    const ls = new LineSegments2(new LineSegmentsGeometry().setPositions(positions), lm);
    ls.userData.vectorSkip = true;
    return ls;
  }

  // ---------------------------------------------------------------- framing
  // Look at a sphere (centre, radius) from direction dir so it fills the view (each half of the
  // split view), with a little margin; then the view lock, if on, sets direction and scale.
  frame(center, radius, dir, margin = 1.1) {
    const c = this.camera, d = (dir.isVector3 ? dir.clone() : new THREE.Vector3(...dir)).normalize();
    const w = (this.container.clientWidth || 800) * (this.split ? 0.5 : 1), h = this.container.clientHeight || 800;
    const vf = c.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * w / h);
    const dist = radius / Math.tan(Math.min(vf, hf) / 2) * margin;
    this.controls.target.copy(center);
    c.position.copy(center).addScaledVector(d, dist);
    c.up.set(0, 1, 0);
    c.near = dist / 200; c.far = dist * 100; c.zoom = 1; c.updateProjectionMatrix();
    this.controls.update();
    this.applyLock();
    this.applyUp();
  }
  // move in on a few points (atoms to check, say), keeping the direction you look from;
  // pad (Å) leaves some of their surroundings in view
  focusOn(points, pad = 5, cut = 2.5) {
    const P = points.map(p => (p.isVector3 ? p : new THREE.Vector3(...p)));
    if (!P.length) return;
    const box = new THREE.Box3().setFromPoints(P), c = box.getCenter(new THREE.Vector3());
    const half = box.getSize(new THREE.Vector3()).length() / 2, r = half + pad;
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.frame(c, r, dir, 1.1);
    // atoms in front would hide the spot in a dense framework: cut away everything nearer than
    // a little in front of it (turning keeps the cut; Fit or any new framing ends it)
    const dist = this.camera.position.distanceTo(c);
    this.camera.near = Math.max(dist / 200, dist - half - cut); this.camera.updateProjectionMatrix();
    this.render();
  }
  // which way is up on screen: a direction in space (e.g. the c axis), or null for the default.
  // Only its part across the line of sight counts; looking straight along it, the default is kept.
  setUp(dir) { this.upDir = dir ? (dir.isVector3 ? dir.clone() : new THREE.Vector3(...dir)).normalize() : null; this.applyUp(); this.render(); }
  applyUp() {
    const c = this.camera, t = this.controls.target, d = c.position.clone().sub(t).normalize();
    const want = this.lock?.up || this.upDir;
    // a drawing with its own orientation (a surface: top, side, tilt) is not turned
    if (!want || this.group.children.some(g => g.userData?.ownUp)) return;
    const u = want.clone().addScaledVector(d, -want.dot(d));
    if (u.length() < 1e-3) return;
    c.up.copy(u.normalize()); c.lookAt(t); this.controls.update();
  }

  // ---------------------------------------------------------------- projection and view lock
  setOrtho(on) {
    const c = this.camera, t = this.controls.target;
    if (!!on === c.ortho) return;
    if (!on && c.zoom !== 1) {
      // keep the apparent size: trade the zoom for distance
      c.position.copy(t).add(c.position.clone().sub(t).multiplyScalar(1 / c.zoom));
    }
    c.zoom = 1; c.setOrtho(!!on);
    if (this.split) this.followCamera();
    this.controls.update(); this.render();
  }
  // height of the view at the orbit target, in scene units (Angstrom for structures)
  // every drawn point (world space), with a radius for instanced spheres and sticks
  eachDrawnPoint(fn) {
    const p = new THREE.Vector3(), m = new THREE.Matrix4(), s = new THREE.Sphere();
    this.group.updateMatrixWorld(true);
    this.group.traverse(o => {
      if (!o.visible || !(o.isMesh || o.isLine || o.isLineSegments) || !o.geometry) return;
      for (let a = o; a; a = a.parent) if (!a.visible) return;
      if (o.material && !Array.isArray(o.material) && o.material.opacity === 0) return;
      const g = o.geometry;
      if (o.isInstancedMesh) {
        if (!g.boundingSphere) g.computeBoundingSphere();
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m); m.premultiply(o.matrixWorld);
          const st = stickOf(g, m);
          if (st) { fn(st.a, st.r); fn(st.b, st.r); continue; }
          s.copy(g.boundingSphere).applyMatrix4(m); fn(s.center, s.radius);
        }
        return;
      }
      for (const key of ['position', 'instanceStart', 'instanceEnd']) {
        const pos = g.attributes?.[key]; if (!pos || (key === 'position' && g.attributes.instanceStart)) continue;
        const step = Math.max(1, Math.floor(pos.count / 20000));
        for (let i = 0; i < pos.count; i += step) fn(p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld), 0);
      }
    });
  }
  // where the drawing covers a frame: {box: [x0, y0, x1, y1], n, cells} in the units of project
  // (perUnit: Å per unit); cells is an n x n mask over box of the parts actually drawn
  screenExtent(project, perUnit, n = 64) {
    const circles = [], tris = [], segs = [];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const grow = (x, y, r = 0) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r); };
    const p = new THREE.Vector3(), m = new THREE.Matrix4(), s = new THREE.Sphere();
    this.group.updateMatrixWorld(true);
    this.group.traverse(o => {
      if (!o.visible || !(o.isMesh || o.isLine || o.isLineSegments) || !o.geometry) return;
      for (let a = o; a; a = a.parent) if (!a.visible) return;
      if (o.material && !Array.isArray(o.material) && o.material.opacity === 0) return;
      const g = o.geometry, P = (attr, i) => project(p.fromBufferAttribute(attr, i).applyMatrix4(o.matrixWorld));
      if (o.isInstancedMesh) {
        if (!g.boundingSphere) g.computeBoundingSphere();
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m); m.premultiply(o.matrixWorld);
          const st = stickOf(g, m);
          if (st) {
            // a stick: circles along it
            const a = project(st.a), b = project(st.b), r = st.r / perUnit, L = Math.hypot(b[0] - a[0], b[1] - a[1]), K = Math.max(1, Math.ceil(L / Math.max(r, 1e-9)));
            for (let t = 0; t <= K; t++) { const x = a[0] + (b[0] - a[0]) * t / K, y = a[1] + (b[1] - a[1]) * t / K; circles.push(x, y, r); grow(x, y, r); }
            continue;
          }
          s.copy(g.boundingSphere).applyMatrix4(m);
          const [x, y] = project(s.center), r = s.radius / perUnit; circles.push(x, y, r); grow(x, y, r);
        }
      } else if (g.attributes.instanceStart) {
        const A = g.attributes.instanceStart, B = g.attributes.instanceEnd;
        for (let i = 0; i < A.count; i++) { const a = P(A, i), b = P(B, i); segs.push(...a, ...b); grow(...a); grow(...b); }
      } else if (g.attributes.position) {
        const pos = g.attributes.position, idx = g.index, cnt = idx ? idx.count : pos.count;
        const pts = []; for (let i = 0; i < pos.count; i++) { const q = P(pos, i); pts.push(q); grow(...q); }
        if (o.isMesh) for (let i = 0; i + 2 < cnt; i += 3) { const [u, v, w] = [0, 1, 2].map(k => pts[idx ? idx.getX(i + k) : i + k]); tris.push(...u, ...v, ...w); }
        else for (let i = 0; i + 1 < pts.length; i += o.isLineSegments ? 2 : 1) segs.push(...pts[i], ...pts[i + 1]);
      }
    });
    if (!(x0 < x1)) return null;
    const cw = (x1 - x0) / n, ch = (y1 - y0) / n, cells = new Uint8Array(n * n);
    const cx = x => Math.min(n - 1, Math.max(0, Math.floor((x - x0) / cw))), cy = y => Math.min(n - 1, Math.max(0, Math.floor((y - y0) / ch)));
    const mark = (i, j) => (cells[j * n + i] = 1);
    for (let k = 0; k < circles.length; k += 3) {
      const [x, y, r] = [circles[k], circles[k + 1], circles[k + 2]];
      for (let j = cy(y - r); j <= cy(y + r); j++) for (let i = cx(x - r); i <= cx(x + r); i++) {
        const X = Math.max(x0 + i * cw, Math.min(x, x0 + (i + 1) * cw)), Y = Math.max(y0 + j * ch, Math.min(y, y0 + (j + 1) * ch));
        if ((X - x) ** 2 + (Y - y) ** 2 <= r * r) mark(i, j);
      }
    }
    for (let k = 0; k < segs.length; k += 4) {
      const [ax, ay, bx, by] = segs.slice(k, k + 4), L = Math.ceil(Math.max(Math.abs(bx - ax) / cw, Math.abs(by - ay) / ch)) + 1;
      for (let t = 0; t <= L; t++) mark(cx(ax + (bx - ax) * t / L), cy(ay + (by - ay) * t / L));
    }
    for (let k = 0; k < tris.length; k += 6) {
      const [ax, ay, bx, by, qx, qy] = tris.slice(k, k + 6);
      const d = (bx - ax) * (qy - ay) - (qx - ax) * (by - ay);
      mark(cx(ax), cy(ay)); mark(cx(bx), cy(by)); mark(cx(qx), cy(qy));
      if (Math.abs(d) < 1e-12) continue;
      for (let j = cy(Math.min(ay, by, qy)); j <= cy(Math.max(ay, by, qy)); j++) for (let i = cx(Math.min(ax, bx, qx)); i <= cx(Math.max(ax, bx, qx)); i++) {
        const X = x0 + (i + 0.5) * cw, Y = y0 + (j + 0.5) * ch;
        const u = ((bx - X) * (qy - Y) - (qx - X) * (by - Y)) / d, v = ((qx - X) * (ay - Y) - (ax - X) * (qy - Y)) / d;
        if (u >= 0 && v >= 0 && u + v <= 1) mark(i, j);
      }
    }
    return { box: [x0, y0, x1, y1], n, cells };
  }
  // fit what is drawn to the view as seen from the current direction: the outline of the
  // drawing on screen, not its bounding sphere (looking down a cube axis the sphere is ~1.7x too wide)
  fitTight(margin = 1.12) {
    if (this.lock || this.split) return;
    const c = this.camera; c.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1);
    const fwd = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 2);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    this.eachDrawnPoint((q, r) => {
      const x = q.dot(right), y = q.dot(up);
      x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r);
    });
    if (!(x0 < x1)) return;
    const t = this.controls.target, depth = t.dot(fwd);
    const center = right.clone().multiplyScalar((x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2).addScaledVector(fwd, depth);
    // the part of the view not under a panel (the drawing is moved into it, coverShift)
    const W = (this.container.clientWidth || 800), h = this.container.clientHeight || 800;
    const cl = this.exporting ? 0 : (this.coveredPx || 0), cr = this.exporting ? 0 : (this.coveredRightPx || 0);
    const w = Math.max(W * 0.3, W - cl - cr);
    // pictures narrower than the screen keep its width, wider ones its height, so fitting the screen fits both
    const halfH = Math.max((y1 - y0) / 2, (x1 - x0) / 2 * h / w) * margin;
    let dist = halfH / Math.tan(c.fov * Math.PI / 360);
    const dir = c.position.clone().sub(t).normalize();
    t.copy(center); c.position.copy(center).addScaledVector(dir, dist);
    c.zoom = 1; c.near = dist / 200; c.far = dist * 100; c.updateProjectionMatrix();
    this.controls.update();
    // in perspective, parts nearer than the middle look larger and can run off the edges:
    // step back until everything is inside the free part of the view
    if (!c.ortho) for (let it = 0; it < 4; it++) {
      c.updateMatrixWorld(); c.updateProjectionMatrix();
      const tanH = Math.tan(c.fov * Math.PI / 360), xl = -1 + 2 * cl / W, xr = 1 - 2 * cr / W, xm = (xl + xr) / 2, hw = (xr - xl) / 2;
      let need = 0; const q = new THREE.Vector3();
      this.eachDrawnPoint((p, r) => {
        const z = p.clone().sub(c.position).dot(fwd) * -1; if (z <= 0) return;
        q.copy(p).project(c); const rr = r / (z * tanH);
        need = Math.max(need, (Math.abs(q.y) + rr) * margin, (Math.abs(q.x - xm) + rr * h / W) / hw * margin);
      });
      if (need <= 1.01) break;
      dist *= need; c.position.copy(t).addScaledVector(dir, dist); c.near = dist / 200; c.far = dist * 100; this.controls.update();
    }
    c.updateProjectionMatrix(); this.render();
  }
  visibleHeight() {
    const c = this.camera;
    return 2 * c.position.distanceTo(this.controls.target) * Math.tan(c.fov * Math.PI / 360) / c.zoom;
  }
  // keep this direction and scale for every structure drawn next (until unlocked)
  lockView(on) {
    if (!on) { this.lock = null; return; }
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    // the drawing's half-width now (A): a picture narrower than the screen keeps that much width,
    // the same for every locked picture, so a series keeps its scale and a square one is not
    // mostly empty when the window is wide
    const c = this.camera; c.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), t = this.controls.target.dot(right);
    let halfW = 0; this.eachDrawnPoint((q, r) => { halfW = Math.max(halfW, Math.abs(q.dot(right) - t) + r); });
    this.lock = { dir, height: this.visibleHeight(), up: this.upDir ? this.camera.up.clone() : null, halfW: halfW || null };
  }
  applyLock() {
    const L = this.lock; if (!L) return;
    const c = this.camera, t = this.controls.target;
    if (this.explicitView) {
      // a view button was pressed: the new direction becomes the locked one
      L.dir = c.position.clone().sub(t).normalize();
      this.explicitView = false;
    }
    const dist = L.height / 2 / Math.tan(c.fov * Math.PI / 360);
    c.zoom = 1;
    c.position.copy(t).addScaledVector(L.dir, dist);
    c.near = dist / 100; c.far = dist * 100; c.updateProjectionMatrix();
    this.controls.update();
  }

  // ---------------------------------------------------------------- section (cutaway)
  // section: {n, p}: everything on the +n side of the plane through p is cut away. Tiles and
  // atoms are removed whole (a clean cut); other views are cut by the graphics card.
  keeps(x) { return !this.section || x.clone().sub(this.section.p).dot(this.section.n) <= 0; }
  clipPlanes() {
    if (!this.section || this.mode === 'tiling' || this.mode === 'structure') return [];
    const { n, p } = this.section;
    return [new THREE.Plane(n.clone().negate(), n.dot(p))];
  }

  // ---------------------------------------------------------------- depth cues (Look: fog, ambient occlusion, shadows)
  bounds() {
    const box = new THREE.Box3().setFromObject(this.group);
    if (box.isEmpty()) return null;
    return box.getBoundingSphere(new THREE.Sphere());
  }
  depthCues(scene, camera, sphere) {
    const L = LOOK;
    // fog: far parts fade towards the background (depth cueing)
    if (L.fog > 0 && sphere) {
      const d = camera.position.distanceTo(sphere.center), R = sphere.radius;
      const near = d - R, far = near + 2 * R / (0.9 * L.fog);
      if (!scene.fog) scene.fog = new THREE.Fog(L.background, near, far);
      scene.fog.color.set(L.background); scene.fog.near = near; scene.fog.far = far;
      scene.traverse(o => { if (o.material?.isLineMaterial && !o.material.fog) { o.material.fog = true; o.material.needsUpdate = true; } });
    } else scene.fog = null;
  }
  shadows(sphere) {
    const L = LOOK, r = this.renderer, on = L.shadows > 0 && !!sphere && !L.flat;
    r.shadowMap.enabled = on; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const light = this.headlight;
    light.castShadow = on;
    if (!on) return;
    if (!this.lightTarget) { this.lightTarget = new THREE.Object3D(); this.scene.add(this.lightTarget); light.target = this.lightTarget; }
    this.lightTarget.position.copy(sphere.center); this.lightTarget.updateMatrixWorld();
    this.camera.updateMatrixWorld(); light.updateMatrixWorld();
    const lp = new THREE.Vector3().setFromMatrixPosition(light.matrixWorld);
    const R = sphere.radius * 1.05, dist = lp.distanceTo(sphere.center);
    const sc = light.shadow.camera;
    sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = Math.max(0.01, dist - R * 1.5); sc.far = dist + R * 1.5; sc.updateProjectionMatrix();
    light.shadow.intensity = L.shadows;
    light.shadow.radius = 4; light.shadow.bias = -0.0004; light.shadow.normalBias = R * 0.004;
    const size = this.exporting ? 4096 : 2048;
    if (light.shadow.mapSize.x !== size) { light.shadow.mapSize.set(size, size); light.shadow.map?.dispose(); light.shadow.map = null; }
    this.group.traverse(o => { if (o.isMesh) { const solid = !(o.material?.transparent) && !o.material?.isMeshBasicMaterial && !o.isLineSegments2; o.castShadow = solid; o.receiveShadow = solid; } });
  }
  renderMain() {
    const r = this.renderer, L = LOOK;
    if (!(L.ao > 0) || L.flat) { r.render(this.scene, this.camera); return; }
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    if (!this.post) {
      const c = new EffectComposer(r);
      const gtao = new GTAOPass(this.scene, this.camera, size.x, size.y);
      gtao.output = GTAOPass.OUTPUT.Default;
      c.addPass(new RenderPass(this.scene, this.camera)); c.addPass(gtao); c.addPass(new OutputPass());
      this.post = { c, gtao, w: 0, h: 0 };
    }
    const P = this.post;
    if (P.w !== size.x || P.h !== size.y) { P.c.setPixelRatio(1); P.c.setSize(size.x, size.y); P.w = size.x; P.h = size.y; }
    const persp = this.camera.isPerspectiveCamera ? 1 : 0;
    for (const m of [P.gtao.gtaoMaterial, P.gtao.depthRenderMaterial].filter(Boolean)) if (m.defines.PERSPECTIVE_CAMERA !== persp) { m.defines.PERSPECTIVE_CAMERA = persp; m.needsUpdate = true; }
    const R = this.lastSphere ? this.lastSphere.radius : 10;
    P.gtao.updateGtaoMaterial({ radius: R * 0.15, distanceExponent: 1, thickness: R * 0.1, scale: 1.6, samples: 16 });
    P.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
    P.gtao.blendIntensity = Math.min(1, L.ao);
    // Through the composer the background would be tone-mapped (and see-through surfaces blend
    // with it), so this path renders without tone mapping and clears with the background's exact
    // value: the clear colour reaches the render target as its sRGB-encoded numbers.
    const old = r.getClearColor(new THREE.Color()), oldA = r.getClearAlpha(), tm = r.toneMapping;
    r.toneMapping = THREE.NoToneMapping;
    r.setClearColor(new THREE.Color().setRGB(old.r, old.g, old.b, THREE.SRGBColorSpace), oldA);
    P.c.render();
    r.setClearColor(old, oldA); r.toneMapping = tm;
  }

  render() {
    const r = this.renderer;
    if (this.camera.ortho) this.camera.updateProjectionMatrix();
    if (this.onRender) try { this.onRender(); } catch (e) { console.warn(e); }
    r.clippingPlanes = this.clipPlanes();
    const cues = LOOK.fog > 0 || LOOK.shadows > 0 || LOOK.ao > 0;
    const sphere = cues ? this.bounds() : null;
    this.lastSphere = sphere;
    this.depthCues(this.scene, this.camera, sphere);
    this.shadows(sphere);
    if (!this.split) { r.setScissorTest(false); this.renderMain(); return; }
    this.depthCues(this.scene2, this.camera2, sphere && new THREE.Box3().setFromObject(this.group2).getBoundingSphere(new THREE.Sphere()));
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const pr = r.getPixelRatio();
    const w = size.x / pr, h = size.y / pr, half = w / 2;
    r.setScissorTest(true);
    r.setViewport(0, 0, half, h); r.setScissor(0, 0, half, h);
    this.camera.aspect = half / h; this.camera.updateProjectionMatrix();
    r.render(this.scene, this.camera);
    r.setViewport(half, 0, half, h); r.setScissor(half, 0, half, h);
    this.camera2.aspect = half / h; this.camera2.updateProjectionMatrix();
    r.render(this.scene2, this.camera2);
    r.setScissorTest(false); r.setViewport(0, 0, w, h);
  }

  // ---------------------------------------------------------------- output framing
  // The camera as it is for a picture of width x height: the same view, with the aspect of the
  // output; a taller output widens the field of view so what fits on screen stays in the picture.
  // the field of view of a picture of w x h (one panel): narrower than the screen, it keeps the
  // screen's width, or with fitContent only as much of it as the drawing takes up (so a square
  // picture of a wide view is not mostly empty); wider, it keeps the screen's height
  outputFov(w, h, fov) {
    const half = this.split ? 0.5 : 1, w0 = (this.container.clientWidth || 800) * half, h0 = this.container.clientHeight || 800;
    if (w / h >= w0 / h0) return fov;
    const c = this.camera, T = Math.tan(fov * Math.PI / 360);
    let hw = w0 / 2;
    if (this.fitContent && !this.split) {
      c.updateMatrixWorld();
      let m = 0;
      const perPx = this.visibleHeight() / h0;
      this.eachDrawnPoint((q, r) => { const p = q.clone().project(c); m = Math.max(m, Math.abs(p.x) * w0 / 2 + r / perPx); });
      if (m > 0) hw = Math.min(hw, m * 1.04);
    } else if (this.lock?.halfW && !this.split) {
      hw = Math.min(hw, this.lock.halfW / (this.visibleHeight() / h0) * 1.04);
    }
    return Math.atan(Math.max(T, hw / (h0 / 2) * T / (w / h))) * 360 / Math.PI;
  }
  withOutputCamera(width, height, fn) {
    const c = this.camera, w0 = this.container.clientWidth || 800, h0 = this.container.clientHeight || 800;
    const half = this.split ? 0.5 : 1;
    const old = { aspect: c.aspect, fov: c.fov, shiftX: c.shiftX };
    c.shiftX = 0; c.updateProjectionMatrix();       // measure the drawing unshifted
    c.aspect = width * half / height;
    c.fov = this.outputFov(width * half, height, old.fov);
    c.updateProjectionMatrix();
    if (this.split) { this.followCamera(); this.camera2.aspect = c.aspect; this.camera2.updateProjectionMatrix(); }
    try { return fn(); } finally {
      c.aspect = old.aspect; c.fov = old.fov; c.shiftX = old.shiftX; c.updateProjectionMatrix();
      if (this.split) this.followCamera();
    }
  }
  // The view as vector shapes, in a frame as wide as the screen view (outline widths keep their
  // screen size) with the aspect of width x height. info(project, view) runs with the same camera:
  // project(Vector3) -> [x, y] in the frame (the left panel in the split view).
  vectorize(width, height, info = null, { prims: wantPrims = true } = {}) {
    const W = this.container.clientWidth || 800, H = W * height / width;
    return this.withOutputCamera(width, height, () => {
      const views = this.split
        ? [{ scene: this.scene, camera: this.camera, rect: { x: 0, y: 0, w: W / 2, h: H } }, { scene: this.scene2, camera: this.camera2, rect: { x: W / 2, y: 0, w: W / 2, h: H } }]
        : [{ scene: this.scene, camera: this.camera, rect: { x: 0, y: 0, w: W, h: H } }];
      const clip = this.clipPlanes();
      if (clip.length) views.forEach(vw => (vw.clip = clip));
      const prims = wantPrims ? sceneToPrims(views, W) : null;
      const rect = views[0].rect, cam = this.camera;
      cam.updateMatrixWorld(true);
      const project = p => { const q = p.clone().project(cam); return [rect.x + (q.x + 1) / 2 * rect.w, rect.y + (1 - q.y) / 2 * rect.h]; };
      const extra = info ? info(project, { rect, camera: cam, visibleHeight: 2 * cam.position.distanceTo(this.controls.target) * Math.tan(cam.fov * Math.PI / 360) / cam.zoom }) : null;
      return { prims, W, H, extra };
    });
  }

  // render at an exact size in pixels (the view is framed the same, with the aspect of the output)
  renderImage(width, height, canvas = null) {
    const r = this.renderer, gl = r.getContext();
    const max = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_TEXTURE_SIZE));
    if (width > max || height > max) throw new Error(`largest size this graphics card can draw is ${max} × ${max} pixels`);
    const oldRatio = r.getPixelRatio(), oldAspect = this.camera.aspect;
    const w0 = this.container.clientWidth || 800, h0 = this.container.clientHeight || 800;
    const res = new THREE.Vector2(); 
    r.setPixelRatio(1); r.setSize(width, height, false);
    this.exporting = true;
    const oldFov = this.camera.fov, oldShift = this.camera.shiftX;
    this.camera.shiftX = 0; this.camera.updateProjectionMatrix();
    this.camera.fov = this.outputFov(width * (this.split ? 0.5 : 1), height, oldFov);
    this.camera.aspect = width * (this.split ? 0.5 : 1) / height;
    this.camera.updateProjectionMatrix();
    // outlines keep their width relative to the picture (as on screen)
    const scale = width / w0;
    for (const m of this.lineMaterials) { m.resolution.set(width, height); m.linewidth = this.opts.edgeWidth * scale; }
    if (this.split) this.followCamera();
    this.render();
    let url = null;
    if (canvas) { canvas.width = width; canvas.height = height; const g = canvas.getContext('2d'); g.clearRect(0, 0, width, height); g.drawImage(r.domElement, 0, 0); }
    else url = r.domElement.toDataURL('image/png');
    this.camera.fov = oldFov; this.camera.aspect = oldAspect; this.camera.shiftX = oldShift; this.camera.updateProjectionMatrix();
    if (this.split) this.followCamera();
    this.exporting = false;
    r.setPixelRatio(oldRatio); r.setSize(w0, h0, false);
    for (const m of this.lineMaterials) { m.resolution.set(w0, h0); m.linewidth = this.opts.edgeWidth; }
    this.render();
    return url;
  }
}
