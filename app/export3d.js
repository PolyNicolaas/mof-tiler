// The view as a 3D model: STL (one colour, millimetres, for 3D printing), GLB (glTF with
// colours and materials: Blender, PowerPoint, web viewers) or USDZ (Keynote, Apple Quick Look).
//
// What is exported is what is drawn: tiles, crystal faces, atoms and bonds, pores, surface
// slabs. Instanced copies become real geometry. See-through overlays (selection and surface
// haloes) are left out; screen-width outlines can be included as thin rods.
import * as THREE from './vendor/three.module.js';
import { sticks } from './meshes.js';

export const MODEL_DEFAULTS = { size: 100, edges: true };

// closed stand-ins for the screen geometries (printable solids: no open tube ends, no poles)
const CLOSED_BALL = new THREE.IcosahedronGeometry(1, 3);
// rods reach a little past both ends, so the two halves of a bond overlap instead of meeting
// cap to cap (coincident faces trouble slicers); the extra length is hidden inside the atoms
const OVERLAP = 0.04;
const CLOSED_STICK = new THREE.CylinderGeometry(1, 1, 1 + 2 * OVERLAP, 16, 1, false).translate(0, 0.5, 0);
function solidOf(g) {
  if (g.type === 'SphereGeometry') return g.parameters.radius === 1 ? CLOSED_BALL : new THREE.IcosahedronGeometry(g.parameters.radius, 3);
  if (g.type === 'CylinderGeometry' && g.parameters.openEnded) {
    if (!g.boundingBox) g.computeBoundingBox();
    if (g.parameters.height === 1 && g.boundingBox.min.y === 0 && g.parameters.radiusTop === 1) return CLOSED_STICK;
    const p = g.parameters, c = new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height * (1 + 2 * OVERLAP), 16, 1, false);
    return c.translate(0, (g.boundingBox.min.y + g.boundingBox.max.y) / 2, 0);
  }
  return g;
}

// One merged geometry per colour/material: [{color, opacity, roughness, metalness, geometry}]
// in scene units. o.edges: outlines (fat lines) as rods of a radius set from the model's size.
export function bakeScene(scene, o = {}) {
  scene.updateMatrixWorld(true);
  const parts = new Map();          // key -> {mat, pos: [], nrm: []}
  const lines = [];                 // [[a, b]] of outlines
  const M = new THREE.Matrix4(), T = new THREE.Matrix4(), N = new THREE.Matrix3();
  const add = (mat, geom, matrix) => {
    geom = solidOf(geom);
    const g = geom.index ? geom.toNonIndexed() : geom;
    const P = g.attributes.position, Nr = g.attributes.normal;
    N.getNormalMatrix(matrix);
    const key = `${mat.color.getHexString()}|${mat.opacity.toFixed(2)}|${(mat.roughness ?? 0.5).toFixed(2)}|${(mat.metalness ?? 0).toFixed(2)}`;
    if (!parts.has(key)) parts.set(key, { mat, pos: [], nrm: [] });
    const part = parts.get(key), v = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(matrix); part.pos.push(v.x, v.y, v.z);
      if (Nr) { n.fromBufferAttribute(Nr, i).applyMatrix3(N).normalize(); part.nrm.push(n.x, n.y, n.z); }
    }
  };
  scene.traverseVisible(obj => {
    const m = obj.material;
    if (obj.isLineSegments2) {
      const s = obj.geometry.attributes.instanceStart, e = obj.geometry.attributes.instanceEnd;
      if (s) for (let i = 0; i < s.count; i++) lines.push([new THREE.Vector3(s.getX(i), s.getY(i), s.getZ(i)).applyMatrix4(obj.matrixWorld), new THREE.Vector3(e.getX(i), e.getY(i), e.getZ(i)).applyMatrix4(obj.matrixWorld)]);
      return;
    }
    if (!obj.isMesh || !m || Array.isArray(m)) return;
    if (m.isMeshBasicMaterial) return;                       // haloes, selection and other overlays
    if (obj.isInstancedMesh) {
      for (let i = 0; i < obj.count; i++) { obj.getMatrixAt(i, M); T.multiplyMatrices(obj.matrixWorld, M); add(m, obj.geometry, T); }
    } else add(m, obj.geometry, obj.matrixWorld);
  });
  const out = [...parts.values()].map(({ mat, pos, nrm }) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (nrm.length === pos.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); else g.computeVertexNormals();
    return { color: '#' + mat.color.getHexString(), opacity: mat.transparent ? mat.opacity : 1, roughness: mat.roughness ?? 0.5, metalness: mat.metalness ?? 0, geometry: g };
  });
  if (o.edges && lines.length && out.length) {
    // outline rods: a thin radius relative to the model
    const box = new THREE.Box3(); for (const p of out) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); }
    const r = box.getSize(new THREE.Vector3()).length() * 0.0018;
    const seen = new Set(), uniq = [];
    for (const [a, b] of lines) {
      const k = [a, b].map(p => p.toArray().map(x => x.toFixed(3)).join(',')).sort().join('|');
      if (!seen.has(k)) { seen.add(k); uniq.push([a, b]); }
    }
    const rods = sticks(uniq, r, new THREE.MeshStandardMaterial());
    const tmp = new THREE.Scene(); tmp.add(rods);
    const baked = bakeScene(tmp, {})[0];
    if (baked) out.push({ ...baked, color: o.edgeColor || '#111111', roughness: 0.6, metalness: 0 });
  }
  return out;
}

// scale and place: longest side = size (in the file's units), centred, resting on the floor
function fit(parts, size, zUp) {
  const box = new THREE.Box3(); for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); }
  const c = box.getCenter(new THREE.Vector3()), s = size / Math.max(...box.getSize(new THREE.Vector3()).toArray(), 1e-9);
  const m = new THREE.Matrix4().makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
  if (zUp) m.premultiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));       // three.js y-up -> z-up
  for (const p of parts) { p.geometry.applyMatrix4(m); }
  const b2 = new THREE.Box3(); for (const p of parts) { p.geometry.computeBoundingBox(); b2.union(p.geometry.boundingBox); }
  const lift = new THREE.Matrix4().makeTranslation(0, zUp ? 0 : -b2.min.y, zUp ? -b2.min.z : 0);
  for (const p of parts) p.geometry.applyMatrix4(lift);
  return parts;
}

// binary STL in millimetres, z up
export function toSTL(parts, size = 100) {
  fit(parts, size, true);
  const tris = parts.reduce((n, p) => n + p.geometry.attributes.position.count / 3, 0);
  const buf = new ArrayBuffer(84 + 50 * tris), dv = new DataView(buf);
  const head = 'mof-tiler model, millimetres';
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i));
  dv.setUint32(80, tris, true);
  let o = 84;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const p of parts) {
    const P = p.geometry.attributes.position;
    for (let i = 0; i < P.count; i += 3) {
      a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2);
      n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
      for (const v of [n, a, b, c]) { dv.setFloat32(o, v.x, true); dv.setFloat32(o + 4, v.y, true); dv.setFloat32(o + 8, v.z, true); o += 12; }
      dv.setUint16(o, 0, true); o += 2;
    }
  }
  return new Uint8Array(buf);
}

function modelScene(parts, size) {
  fit(parts, size, false);
  const scene = new THREE.Scene();
  parts.forEach((p, i) => {
    const mat = new THREE.MeshStandardMaterial({ color: p.color, roughness: p.roughness, metalness: p.metalness, transparent: p.opacity < 1, opacity: p.opacity, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(p.geometry, mat); mesh.name = `part ${i + 1}`;
    scene.add(mesh);
  });
  return scene;
}
// glTF binary (metres; 0.1 = a 10 cm model)
export async function toGLB(parts, size = 0.1) {
  const { GLTFExporter } = await import('./vendor/GLTFExporter.js');
  return new Uint8Array(await new GLTFExporter().parseAsync(modelScene(parts, size), { binary: true }));
}
// USDZ (metres), for Keynote and Apple Quick Look
export async function toUSDZ(parts, size = 0.1) {
  const { USDZExporter } = await import('./vendor/USDZExporter.js');
  return new USDZExporter().parseAsync(modelScene(parts, size));
}
