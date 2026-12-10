// Literature checks of the crystal-shape code (run by scripts/check.sh).
// Wang, J. Phys. Chem. B 2000, 104, 1153, Fig. 5a: with R = rate{100} / rate{111}, a cubic
// crystal is a cube up to R = 1/sqrt(3) = 0.577, a cuboctahedron at R = sqrt(3)/2 = 0.866
// (63.4 % {100} : 36.6 % {111} of the surface) and an octahedron from R = sqrt(3) = 1.732.
import { faceFamilies, wulffShape } from '../app/morphology.js';

const cell = [[10, 0, 0], [0, 10, 0], [0, 0, 10]];
const { families } = faceFamilies(cell, { points: [[0, 0, 0]], maxIndex: 1 });
const i100 = families.findIndex(f => f.label === '{100}'), i111 = families.findIndex(f => f.label === '{111}');
const share = R => {
  const s = wulffShape(families, cell, families.map((_, i) => (i === i100 ? R : i === i111 ? 1 : 50)));
  const tot = s.areaByFamily.reduce((a, b) => a + b, 0);
  return [s.areaByFamily[i100] / tot, s.areaByFamily[i111] / tot];
};
const cases = [
  ['cube below R = 0.577', 0.57, ([a, b]) => a > 0.999 && b < 1e-3],
  ['{111} appears above R = 0.577', 0.60, ([, b]) => b > 1e-3],
  ['cuboctahedron at R = 0.866', Math.sqrt(3) / 2, ([a, b]) => Math.abs(a - 0.634) < 0.002 && Math.abs(b - 0.366) < 0.002],
  ['{100} still there below R = 1.732', 1.70, ([a]) => a > 1e-4],
  ['octahedron above R = 1.732', 1.74, ([a, b]) => b > 0.999 && a < 1e-3],
];
let bad = 0;
for (const [name, R, ok] of cases) {
  const s = share(R), pass = ok(s);
  console.log(`   ${pass ? 'ok  ' : 'FAIL'} ${name} (R = ${R.toFixed(3)}: {100} ${(100 * s[0]).toFixed(1)} %, {111} ${(100 * s[1]).toFixed(1)} %)`);
  if (!pass) bad++;
}
if (bad) { console.log(`${bad} morphology check(s) failed`); process.exit(1); }
