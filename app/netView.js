// Drawing a net: vertices as balls, edges as sticks, over a chosen number of unit cells.
// Vertex numbers are kept (userData.vertexIndex) so the same vertex can be found in two drawings.
import * as THREE from './vendor/three.module.js';

export const NET_PALETTE = ['#1f5fbf', '#e8590c', '#2e9e45', '#8e44ad', '#c8102e', '#00a6a6', '#b58900', '#5c5c5c'];

export const NET_DEFAULTS = {
  repeat: [1, 1, 1],
  vertexRadius: 0.07,     // as a fraction of the mean edge length
  edgeRadius: 0.025,
  edgeColor: '#7a7f87',
  typeColors: {},         // type -> colour (defaults from NET_PALETTE)
  highlight: null,        // vertex index to highlight in both drawings
  showCell: true,
  edges: 'inside',        // 'inside': every vertex image in the cells (boundaries too) with whole edges between them
                          // 'stubs' : one image per vertex, every edge drawn halfway (shows the full connectivity)
};

function material(color, o) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, metalness: 0, clearcoat: o.clearcoat ?? 0.7, clearcoatRoughness: 0.12, envMapIntensity: 0.55 });
}

export function typeColor(net, o, type) {
  if (o.typeColors[type]) return o.typeColors[type];
  const types = [...new Set(net.types)];
  return NET_PALETTE[types.indexOf(type) % NET_PALETTE.length];
}

export function buildNet(net, opts = {}) {
  const o = { ...NET_DEFAULTS, ...opts };
  const A = net.cell.map(v => new THREE.Vector3(...v));
  const cart = f => A[0].clone().multiplyScalar(f[0]).add(A[1].clone().multiplyScalar(f[1])).add(A[2].clone().multiplyScalar(f[2]));
  const wrap = f => f.map(x => x - Math.floor(x));
  const reps = [];
  for (let a = 0; a < o.repeat[0]; a++) for (let b = 0; b < o.repeat[1]; b++) for (let c = 0; c < o.repeat[2]; c++) reps.push([a, b, c]);
  // mean edge length sets the scale of balls and sticks
  let mean = 0;
  for (const [i, j, s] of net.edges) mean += cart(net.frac[j].map((x, d) => x + s[d] - net.frac[i][d])).length();
  mean = mean / Math.max(1, net.edges.length) || 1;
  const rv = o.vertexRadius * mean, re = o.edgeRadius * mean;

  const group = new THREE.Group(), pickables = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  // the vertex images to draw, and the edge segments between them
  const eps = 1e-3, R = o.repeat;
  const inside = f => f.every((x, d) => x > -eps && x < R[d] + eps);
  const images = [];                        // [vertex, fractional position]
  if (o.edges === 'inside') {
    net.frac.forEach((f0, i) => {
      const w = wrap(f0);
      for (let a = -1; a <= R[0]; a++) for (let b = -1; b <= R[1]; b++) for (let c = -1; c <= R[2]; c++) {
        const f = [w[0] + a, w[1] + b, w[2] + c];
        if (inside(f)) images.push([i, f]);
      }
    });
  } else {
    for (const rep of reps) net.frac.forEach((f0, i) => images.push([i, wrap(f0).map((x, d) => x + rep[d])]));
  }
  const segs = [];
  const byVertex = new Map();
  for (const [i, f] of images) { if (!byVertex.has(i)) byVertex.set(i, []); byVertex.get(i).push(f); }
  for (const [i, j, s] of net.edges) {
    const dv = net.frac[j].map((x, d) => x + s[d] - net.frac[i][d]);
    for (const fi of byVertex.get(i) || []) {
      const fj = fi.map((x, d) => x + dv[d]);
      if (o.edges === 'inside') { if (inside(fj)) segs.push([cart(fi), cart(fj)]); }
      else segs.push([cart(fi), cart(fi).lerp(cart(fj), 0.5)]);
    }
    if (o.edges !== 'inside') for (const fj0 of byVertex.get(j) || []) {
      const fi = fj0.map((x, d) => x - dv[d]);
      segs.push([cart(fj0), cart(fj0).lerp(cart(fi), 0.5)]);
    }
  }
  // vertices, one instanced mesh per type
  const byType = new Map();
  images.forEach(([i, f]) => { const t = net.types[i]; if (!byType.has(t)) byType.set(t, []); byType.get(t).push([i, f]); });
  const sphere = new THREE.SphereGeometry(1, 24, 16);
  for (const [t, list] of byType) {
    const mesh = new THREE.InstancedMesh(sphere, material(typeColor(net, o, t), o), list.length);
    mesh.userData.vertexIndex = [];
    list.forEach(([i, f], k) => {
      const r = i === o.highlight ? rv * 1.8 : rv;
      m4.compose(cart(f), q, sc.set(r, r, r)); mesh.setMatrixAt(k, m4); mesh.userData.vertexIndex.push(i);
    });
    group.add(mesh); pickables.push(mesh);
  }
  const halves = segs;
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true); cyl.translate(0, 0.5, 0);
  const sticks = new THREE.InstancedMesh(cyl, material(o.edgeColor, o), halves.length);
  const up = new THREE.Vector3(0, 1, 0);
  halves.forEach(([a, b], k) => {
    const d = b.clone().sub(a), len = d.length();
    q.setFromUnitVectors(up, d.normalize()); m4.compose(a, q, sc.set(re, len, re)); sticks.setMatrixAt(k, m4);
  });
  group.add(sticks);
  if (o.showCell) {
    const R = o.repeat, pts = [];
    const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1]].map(c => c.map((x, d) => x * R[d]));
    for (const [a, b] of [[0, 1], [0, 2], [0, 3], [1, 4], [1, 5], [2, 4], [2, 6], [3, 5], [3, 6], [4, 7], [5, 7], [6, 7]]) pts.push(cart(C[a]), cart(C[b]));
    group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#9aa0a8' })));
  }
  const center = cart(o.repeat.map(x => x / 2));
  const radius = cart(o.repeat).length() / 2 + rv * 2;
  return { group, pickables, center, radius, mean };
}
