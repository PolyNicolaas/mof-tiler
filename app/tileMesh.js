// One tile as triangles and outline segments: its faces shrunk towards the tile's centre and
// bowed outwards (bulge). Used by the viewer for the cluster and by the tile shelf for its
// pictures of each kind of tile, so both draw a tile the same way.
import * as THREE from './vendor/three.module.js';

// tile: {center, faces: [[[x,y,z], ...], ...]}; shift: THREE.Vector3 (cell translation)
// returns {c, pos, nrm, seg, polys, faces}: triangle positions and normals (flat arrays),
// outline segments, each face's shrunk polygon with its outward normal, and per face its
// centroid, normal and the shrunk points (for windows drawn between tiles)
export function tileFaces(tile, shift, shrink, bulge) {
  const c = new THREE.Vector3(...tile.center).add(shift);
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
