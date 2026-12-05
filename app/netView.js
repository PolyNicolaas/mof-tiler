// Drawing a net: vertices as balls, edges as sticks, over a chosen number of unit cells.
// Vertex numbers are kept (userData.vertexIndex) so the same vertex can be found in two drawings.
import * as THREE from './vendor/three.module.js';
import { surface, NET_TYPE_COLORS } from './look.js';
import { balls, sticks, cellBox, groupBy } from './meshes.js';

export const NET_DEFAULTS = {
  repeat: [1, 1, 1],
  vertexRadius: 0.07,     // as a fraction of the mean edge length
  edgeRadius: 0.025,
  edgeColor: '#7a7f87',
  typeColors: {},         // type -> colour (default: look.js NET_TYPE_COLORS)
  highlight: null,        // vertex index to highlight in both drawings
  showCell: true,
  edges: 'inside',        // 'inside': every vertex image in the cells (boundaries too) with whole edges between them
                          // 'stubs' : one image per vertex, every edge drawn halfway (shows the full connectivity)
};

export function typeColor(net, o, type) {
  if (o.typeColors[type]) return o.typeColors[type];
  const types = [...new Set(net.types)];
  return NET_TYPE_COLORS[types.indexOf(type) % NET_TYPE_COLORS.length];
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
  // vertices, one instanced mesh per type (vertexIndex: which vertex each copy is)
  for (const [t, list] of groupBy(images, ([i]) => net.types[i])) {
    const mesh = balls(list.map(([i, f]) => [cart(f), i === o.highlight ? rv * 1.8 : rv]), surface(typeColor(net, o, t)));
    mesh.userData.vertexIndex = list.map(([i]) => i);
    group.add(mesh); pickables.push(mesh);
  }
  group.add(sticks(segs, re, surface(o.edgeColor)));
  if (o.showCell) group.add(cellBox(cart, o.repeat));
  const center = cart(o.repeat.map(x => x / 2));
  const radius = cart(o.repeat).length() / 2 + rv * 2;
  return { group, pickables, center, radius, mean };
}
