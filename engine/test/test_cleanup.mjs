// The suggested clean-up on every example CIF that states its formula: nothing may be left
// unresolved, and the atoms per cell must match _chemical_formula_sum × Z (so a disorder kept
// twice, like ZIF-8's methyl hydrogens before PART -1 was handled, fails here).
//   node engine/test/test_cleanup.mjs
import { readdirSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { readCIF } from '../../app/structure.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'examples');
let bad = 0, n = 0;
for (const f of readdirSync(dir).filter(x => x.endsWith('.cif'))) {
  const st = readCIF(readFileSync(join(dir, f), 'utf8'), f);
  if (!st.cifFormula) continue;
  n++;
  const edits = st.suggestedCleanup({});
  const c = {}; for (const a of st.atoms) c[a.el] = (c[a.el] || 0) + 1;
  const els = new Set([...Object.keys(c), ...Object.keys(st.cifFormula)]);
  const off = [...els].filter(e => Math.abs((c[e] || 0) - (st.cifFormula[e] || 0)) > 0.5).map(e => `${e} ${c[e] || 0} vs ${st.cifFormula[e] || 0}`);
  const unresolved = st.issues.filter(i => ['disorder', 'partial', 'clash'].includes(i.kind)).map(i => i.kind);
  const ok = !off.length && !unresolved.length;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${f}: ${edits.length} edits${off.length ? '; formula differs from the CIF: ' + off.join(', ') : ''}${unresolved.length ? '; unresolved: ' + unresolved.join(', ') : ''}`);
}
console.log(`${n} CIFs with a formula checked`);
process.exit(bad ? 1 : 0);
