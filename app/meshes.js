// Building blocks shared by every drawing: instanced balls and sticks, the unit-cell box and
// the faces of a convex crystal shape. One geometry each, reused by atoms, nets, surface slabs,
// pores, crystal shapes and growth frames (the vector export recognises them by their type).
import * as THREE from './vendor/three.module.js';
import { LOOK } from './look.js';

const SPHERE = new THREE.SphereGeometry(1, 24, 16);
const STICK = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).translate(0, 0.5, 0);    // from 0 to +y, length 1
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

// balls: [[position (Vector3), radius], ...] in one material
export function balls(list, material) {
  const mesh = new THREE.InstancedMesh(SPHERE, material, Math.max(1, list.length));
  list.forEach(([p, r], k) => { m4.compose(p, q.identity(), sc.set(r, r, r)); mesh.setMatrixAt(k, m4); });
  mesh.count = list.length;
  return mesh;
}

// sticks: [[from, to], ...] (Vector3) of one radius, in one material
export function sticks(list, radius, material) {
  const mesh = new THREE.InstancedMesh(STICK, material, Math.max(1, list.length));
  const d = new THREE.Vector3();
  list.forEach(([a, b], k) => {
    d.subVectors(b, a); const len = d.length();
    q.setFromUnitVectors(UP, len > 0 ? d.divideScalar(len) : UP);
    m4.compose(a, q, sc.set(radius, len, radius)); mesh.setMatrixAt(k, m4);
  });
  mesh.count = list.length;
  return mesh;
}

// group items by a key: [[key, [items]], ...]
export function groupBy(items, key) {
  const m = new Map();
  for (const it of items) { const k = key(it); if (!m.has(k)) m.set(k, []); m.get(k).push(it); }
  return m;
}

// the edges of `repeat` unit cells from `origin`; cart: fractional -> Cartesian (Vector3)
export function cellBox(cart, repeat, origin = [0, 0, 0]) {
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1]].map(c => c.map((x, d) => origin[d] + x * repeat[d]));
  const pts = [];
  for (const [a, b] of [[0, 1], [0, 2], [0, 3], [1, 4], [1, 5], [2, 4], [2, 6], [3, 5], [3, 6], [4, 7], [5, 7], [6, 7]]) pts.push(cart(C[a]), cart(C[b]));
  return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: LOOK.cellLines }));
}

// The faces of a crystal shape (morphology.wulffShape), one mesh per face family, flat shaded.
// material(family) -> material. Returns { meshes, edges: [Vector3 a, b, ...] } with each mesh
// carrying its polygons for the vector export.
export function shapeFaces(shape, material) {
  const byFam = groupBy(shape.faces, f => f.family);
  const meshes = [], edges = [];
  for (const [fam, faces] of byFam) {
    const pos = [];
    for (const f of faces) {
      const P = f.polygon, c = P.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / P.length);
      for (let k = 0; k < P.length; k++) {
        const a = P[k], b = P[(k + 1) % P.length];
        pos.push(c.x, c.y, c.z, a.x, a.y, a.z, b.x, b.y, b.z);
        edges.push(a, b);
      }
    }
    // a family without a material is left open: only its outline is drawn
    const mat = material(fam);
    if (!mat) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mat);
    mesh.userData.polys = faces.map(f => ({ pts: f.polygon.map(p => p.clone()), n: f.normal.clone().normalize() }));
    mesh.userData.family = fam;
    meshes.push(mesh);
  }
  return { meshes, edges };
}
