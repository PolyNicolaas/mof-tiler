// Signatures of tilings given as 3dt face lists (TILING ... FACES ... END), e.g. RCSR's 3dt input files.
// Uses webGavrog (Apache-2.0) to rebuild each tiling as a Delaney-Dress symbol, then counts:
//   for a tile class T (an orbit of <0,1,2>), with chamber orbits of its faces <0,1>, edges <0,2>, vertices <1,2>,
//   the order s of its stabiliser follows from Euler's formula on the tile's surface (V - E + F = 2):
//     s = 2 / ( sum_v |Ov| / (2 m12) - sum_e |Oe| / 4 + sum_f |Of| / (2 m01) )
//   a face class f contributes s |Of| / (2 m01) faces of size m01, and tiles per cell are proportional to 1/s.
// usage: node tilingSignature.js WEBGAVROG_BUILD_DIR file1.cgd file2.cgd ... > out.tsv
const path = require('path');
const fs = require('fs');
const build = process.argv[2];
const { structures } = require(path.join(build, 'io', 'cgd.js'));
const props = require(path.join(build, 'dsymbols', 'properties.js'));

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
function signature(ds) {
  const tiles = props.orbits(ds, [0, 1, 2]);
  const kinds = [];
  for (const T of tiles) {
    const inT = new Set(T);
    const sub = idx => props.orbits(ds, idx, T).filter(o => inT.has(o[0]));
    const faces = sub([0, 1]), edgesO = sub([0, 2]), verts = sub([1, 2]);
    let x = 0;
    for (const o of verts) x += o.length / (2 * ds.m(1, 2, o[0]));
    for (const o of edgesO) x -= o.length / 4;
    for (const o of faces) x += o.length / (2 * ds.m(0, 1, o[0]));
    const s = 2 / x;
    const count = {};
    for (const o of faces) {
      const k = ds.m(0, 1, o[0]);
      count[k] = (count[k] || 0) + (s * o.length) / (2 * k);
    }
    const sym = '[' + Object.keys(count).map(Number).sort((a, b) => a - b)
      .map(k => `${k}^${Math.round(count[k])}`).join('.') + ']';
    kinds.push({ sym, w: 1 / s });
  }
  // tiles per cell are proportional to 1/s: make them the smallest integers
  const byS = {};
  for (const { sym, w } of kinds) byS[sym] = (byS[sym] || 0) + w;
  const ws = Object.values(byS), m = Math.min(...ws);
  let ints = Object.fromEntries(Object.entries(byS).map(([k, w]) => [k, Math.round((w / m) * 1000)]));
  const g = Object.values(ints).reduce(gcd);
  ints = Object.fromEntries(Object.entries(ints).map(([k, n]) => [k, n / g]));
  return Object.entries(ints).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
    .map(([k, n]) => (n === 1 ? '' : n) + k).join('+');
}

for (const f of process.argv.slice(3)) {
  const name = path.basename(f).replace(/-3dt\.cgd$/, '');
  try {
    let done = false;
    for (const s of structures(fs.readFileSync(f, 'utf8').replace(/\r\n?/g, '\n'))) {
      if (!s.symbol) continue;
      console.log(`${name}\t${signature(s.symbol)}\t${s.group || ''}`);
      done = true; break;
    }
    if (!done) console.log(`${name}\t(none)\t`);
  } catch (e) {
    console.log(`${name}\t(error)\t${String(e.message || e).slice(0, 80)}`);
  }
}
