// One tile as triangles and outline segments: its faces shrunk towards the tile's centre and
// bowed outwards (bulge). Used by the viewer for the cluster and by the tile shelf for its
// pictures of each kind of tile, so both draw a tile the same way.
import * as THREE from './vendor/three.module.js';

// tile: {center, faces: [[[x,y,z], ...], ...]}; shift: THREE.Vector3 (cell translation)
// returns {c, pos, nrm, seg, polys, faces}: triangle positions and normals (flat arrays),
// outline segments, each face's shrunk polygon with its outward normal, and per face its
// centroid, normal and the shrunk points (for windows drawn between tiles)
export function tileFaces(tile, shift, shrink, bulge, bevel = 0) {
  const c = new THREE.Vector3(...tile.center).add(shift);
  if (bevel > 0) return roundedTile(tile, c, shift, shrink, bevel);
  const pos = [], nrm = [], seg = [], polys = [];
  for (const face of tile.faces) {
    const pts = face.map(p => new THREE.Vector3(...p).add(shift).sub(c).multiplyScalar(shrink).add(c));
    const fc = pts.reduce((a, b) => a.clone().add(b), new THREE.Vector3()).multiplyScalar(1 / pts.length);
    // face normal (outward)
    const fn = new THREE.Vector3();
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k], b = pts[(k + 1) % pts.length];
      fn.add(new THREE.Vector3().subVectors(a, fc).cross(new THREE.Vector3().subVectors(b, fc)));
    }
    fn.normalize();
    if (fn.dot(new THREE.Vector3().subVectors(fc, c)) < 0) fn.negate();
    polys.push({ pts, n: fn.clone(), fc });
    const span = Math.max(...pts.map(p => p.distanceTo(fc)));
    const apex = fc.clone().add(fn.clone().multiplyScalar(bulge * span));
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k], b = pts[(k + 1) % pts.length];
      // smooth-ish normals: apex uses the face normal, rim vertices lean outwards
      const na = fn.clone().add(new THREE.Vector3().subVectors(a, fc).normalize().multiplyScalar(bulge * 3.5)).normalize();
      const nb = fn.clone().add(new THREE.Vector3().subVectors(b, fc).normalize().multiplyScalar(bulge * 3.5)).normalize();
      pos.push(apex.x, apex.y, apex.z, a.x, a.y, a.z, b.x, b.y, b.z);
      nrm.push(fn.x, fn.y, fn.z, na.x, na.y, na.z, nb.x, nb.y, nb.z);
      seg.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  return { c, pos, nrm, seg, polys };
}

// the tile's size: the largest distance from its centre to a corner
export function tileSize(tile) {
  let r = 0;
  for (const f of tile.faces) for (const p of f) r = Math.max(r, Math.hypot(p[0] - tile.center[0], p[1] - tile.center[1], p[2] - tile.center[2]));
  return r;
}

// A tile with rounded edges and corners (the look of POV-Ray tiling posters): each face is
// inset in its own plane, each edge becomes a fillet that meets both faces tangentially
// (a quadratic Bezier with the old edge as its control point, normals turning from one
// face's to the other's), and each corner a patch built the same way about the corner.
// bevel: the inset, as a fraction of the tile's shortest edge (0.05-0.45). Faces stay flat
// (no bulge), and there are no outline segments: the rounded edges take the rims' place.
const STEPS = 5;
function roundedTile(tile, c, shift, shrink, bevel) {
  const pos = [], nrm = [], polys = [];
  const tri = (a, b, d, na, nb, nd) => { pos.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z); nrm.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nd.x, nd.y, nd.z); };
  const key = p => `${Math.round(p.x * 1e3)},${Math.round(p.y * 1e3)},${Math.round(p.z * 1e3)}`;
  const faces = tile.faces.map(face => {
    const pts = face.map(p => new THREE.Vector3(...p).add(shift).sub(c).multiplyScalar(shrink).add(c));
    const fc = pts.reduce((a, b) => a.clone().add(b), new THREE.Vector3()).multiplyScalar(1 / pts.length);
    const fn = new THREE.Vector3();
    for (let k = 0; k < pts.length; k++) fn.add(new THREE.Vector3().subVectors(pts[k], fc).cross(new THREE.Vector3().subVectors(pts[(k + 1) % pts.length], fc)));
    fn.normalize();
    if (fn.dot(new THREE.Vector3().subVectors(fc, c)) < 0) fn.negate();
    return { pts, fc, fn };
  });
  let lmin = Infinity;
  for (const { pts } of faces) for (let k = 0; k < pts.length; k++) lmin = Math.min(lmin, pts[k].distanceTo(pts[(k + 1) % pts.length]));
  const b = Math.min(0.45, bevel) * lmin;
  // inset each face: every corner moves along the in-plane bisector so both edges move in by b
  for (const F of faces) {
    const { pts, fc, fn } = F, n = pts.length;
    F.inner = pts.map((p, k) => {
      const e1 = new THREE.Vector3().subVectors(p, pts[(k - 1 + n) % n]).normalize();
      const e2 = new THREE.Vector3().subVectors(pts[(k + 1) % n], p).normalize();
      const toC = new THREE.Vector3().subVectors(fc, p);
      const in1 = new THREE.Vector3().crossVectors(fn, e1); if (in1.dot(toC) < 0) in1.negate();
      const in2 = new THREE.Vector3().crossVectors(fn, e2); if (in2.dot(toC) < 0) in2.negate();
      const d = in1.clone().add(in2); if (d.lengthSq() < 1e-9) d.copy(toC);
      d.normalize();
      const along = Math.min(b / Math.max(d.dot(in1), 0.2), 0.45 * toC.length());
      return p.clone().addScaledVector(d, along);
    });
    F.keys = pts.map(key);
    polys.push({ pts, n: fn.clone(), fc });
    // the flat face: a fan over the inset polygon
    const fcIn = F.inner.reduce((a, q) => a.clone().add(q), new THREE.Vector3()).multiplyScalar(1 / n);
    for (let k = 0; k < n; k++) tri(fcIn, F.inner[k], F.inner[(k + 1) % n], fn, fn, fn);
  }
  // the fillet profile from face f's inset point to face g's, about the old corner point E
  const bez = (qf, E, qg, t) => qf.clone().multiplyScalar((1 - t) ** 2).addScaledVector(E, 2 * t * (1 - t)).addScaledVector(qg, t * t);
  const nlerp = (a, d, t) => a.clone().multiplyScalar(1 - t).addScaledVector(d, t).normalize();
  // edges: each edge (two corner keys) is shared by two faces
  const edges = new Map();
  faces.forEach((F, fi) => F.pts.forEach((p, k) => {
    const k2 = (k + 1) % F.pts.length, a = F.keys[k], d = F.keys[k2];
    const id = a < d ? a + '|' + d : d + '|' + a;
    if (!edges.has(id)) edges.set(id, []);
    edges.get(id).push({ fi, k, k2 });
  }));
  for (const list of edges.values()) {
    if (list.length !== 2) continue;
    const [A, B] = list, FA = faces[A.fi], FB = faces[B.fi];
    // B runs the edge the other way round: its k2 is A's k
    const pairs = [[FA.pts[A.k], FA.inner[A.k], FB.inner[B.k2]], [FA.pts[A.k2], FA.inner[A.k2], FB.inner[B.k]]];
    const curve = ([E, qf, qg]) => Array.from({ length: STEPS + 1 }, (_, i) => [bez(qf, E, qg, i / STEPS), nlerp(FA.fn, FB.fn, i / STEPS)]);
    const c0 = curve(pairs[0]), c1 = curve(pairs[1]);
    for (let i = 0; i < STEPS; i++) {
      tri(c0[i][0], c1[i][0], c1[i + 1][0], c0[i][1], c1[i][1], c1[i + 1][1]);
      tri(c0[i][0], c1[i + 1][0], c0[i + 1][0], c0[i][1], c1[i + 1][1], c0[i + 1][1]);
    }
  }
  // corners: for each corner, the faces round it in order; a fan from the corner patch's
  // middle to the fillet profiles between consecutive faces
  const corners = new Map();
  faces.forEach((F, fi) => F.keys.forEach((kk, k) => {
    if (!corners.has(kk)) corners.set(kk, { E: F.pts[k], at: [] });
    const n = F.pts.length;
    corners.get(kk).at.push({ fi, k, prev: F.keys[(k - 1 + n) % n], next: F.keys[(k + 1) % n] });
  }));
  for (const { E, at } of corners.values()) {
    if (at.length < 3) continue;
    // order: the face after f is the one whose 'prev' neighbour is f's 'next' (they share that edge)
    const ring = [at[0]];
    while (ring.length < at.length) {
      const last = ring[ring.length - 1];
      const nx = at.find(x => !ring.includes(x) && (x.prev === last.next || x.next === last.prev || x.next === last.next || x.prev === last.prev) && (x.prev === last.next || x.next === last.prev || x.prev === last.prev || x.next === last.next));
      if (!nx) break;
      ring.push(nx);
    }
    if (ring.length !== at.length) continue;
    const qs = ring.map(x => faces[x.fi].inner[x.k]), ns = ring.map(x => faces[x.fi].fn);
    const mid = qs.reduce((a, q) => a.clone().add(q), new THREE.Vector3()).multiplyScalar(0.5 / qs.length).addScaledVector(E, 0.5);
    const nm = ns.reduce((a, q) => a.clone().add(q), new THREE.Vector3()).normalize();
    for (let r = 0; r < ring.length; r++) {
      const s = (r + 1) % ring.length;
      let prevP = qs[r], prevN = ns[r];
      for (let i = 1; i <= STEPS; i++) {
        const t = i / STEPS, P = bez(qs[r], E, qs[s], t), N = nlerp(ns[r], ns[s], t);
        tri(mid, prevP, P, nm, prevN, N);
        prevP = P; prevN = N;
      }
    }
  }
  return { c, pos, nrm, seg: [], polys };
}
