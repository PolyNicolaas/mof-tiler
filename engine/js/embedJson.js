// mof-tiler helper: symmetric embedding of a periodic graph with webGavrog.
// Copied into webGavrog (Apache-2.0, O. Delgado-Friedrichs) by scripts/setup.sh; uses its modules unmodified.
// input JSON: {"dim":3,"edges":[[head, tail, [s1,s2,s3]], ...]}  (1-based vertices)
// output JSON: {"gram": 3x3, "positions": {v: [x,y,z]}, "group": "..."}
// webGavrog's spring embedder picks orbits with Math.random; seed it so that the
// same net always gets the same positions (tilings can depend on small shifts).
const seeded = (a => () => {
  a |= 0; a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
})(20071234);
Math.random = seeded;

import * as fs from 'fs';
import * as periodic from '../pgraphs/periodic';
import { embed } from '../pgraphs/embedding';
import * as symmetries from '../pgraphs/symmetries';
import { identifySpacegroup } from '../spacegroups/spacegroupFinder';

const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const G = periodic.makeGraph(input.edges);
const syms = symmetries.symmetries(G).symmetries;
const sg = identifySpacegroup(syms.map(s => s.transform));
const e = embed(G);
const which = process.argv[3] === 'barycentric' ? e.barycentric : e.spring;
const out = { gram: which.gram, positions: which.positions, group: sg.groupName,
              nsym: syms.length, toStd: String(sg.toStd) };
fs.writeFileSync(process.argv[4] || '/dev/stdout', JSON.stringify(out));
