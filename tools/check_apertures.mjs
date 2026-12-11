// Checks of the window (aperture) measurement (run by scripts/check.sh).
// A window's size must not depend on which node its face lists first. ZIF-1 (crb, P2_1/n) has
// 8-rings puckered about 2.7 A out of their plane; before the in-plane basis was projected onto
// the plane, its four symmetry-equivalent 8-rings measured 2.3, 2.6, 3.3 and 4.1 A.
import { findApertures } from '../app/apertures.js';

const L = 30, cell = [[L, 0, 0], [0, L, 0], [0, 0, L]];
const c = [15, 15, 15], R = 6, pucker = 2.5;
// a crown-shaped 8-ring: nodes alternately above and below the z = 15 plane
const ring = Array.from({ length: 8 }, (_, k) => {
  const t = 2 * Math.PI * k / 8;
  return [c[0] + R * Math.cos(t), c[1] + R * Math.sin(1.0 * t) * 0.7, c[2] + (k % 2 ? pucker : -pucker)];
});
// atoms: one at each node, and one off-centre in the plane so the opening is not round
const atoms = [...ring, [c[0] + 2.0, c[1] + 0.5, c[2] + 0.3]].map(x => ({ el: 'C', frac: x.map(v => v / L) }));
const st = { cell: [[L, 0, 0], [0, L, 0], [0, 0, L]], atoms };

let fail = 0;
const ds = [];
for (let s = 0; s < 8; s++) for (const rev of [false, true]) {
  let f = ring.slice(s).concat(ring.slice(0, s)); if (rev) f = f.reverse();
  const tiling = { cell, tiles: [{ type: 0, faces: [f] }], types: [{ symbol: 'test' }] };
  const { windows } = findApertures(tiling, st);
  ds.push(windows[0].d);
}
const lo = Math.min(...ds), hi = Math.max(...ds);
const ok = hi - lo < 0.05;
console.log(`  ${ok ? 'ok  ' : 'FAIL'} puckered 8-ring, 16 vertex orders: Ø ${lo.toFixed(2)}–${hi.toFixed(2)} Å`);
if (!ok) fail++;
if (fail) { console.log('aperture check failed'); process.exit(1); }
console.log('aperture check passed');
