// node engine/test/test_structure.mjs file.cif ...
import { readFileSync } from 'fs';
import { readCIF } from '../../app/structure.js';
for (const f of process.argv.slice(2)) {
  const t0 = Date.now();
  const st = readCIF(readFileSync(f, 'utf8'), f.split('/').pop());
  const els = {}; for (const a of st.atoms) els[a.el] = (els[a.el] || 0) + 1;
  const fr = st.fragments();
  console.log(`${f.split('/').pop()}: ${st.atoms.length} atoms ${JSON.stringify(els)} bonds=${st.bonds.length} ` +
    `fragments=${fr.length} (periodic dims ${[...new Set(fr.map(x => x.dim))]}) ${Date.now() - t0} ms`);
  for (const w of st.warnings) console.log('   warn:', w);
  for (const i of st.issues) {
    if (i.kind === 'disorder') console.log(`   disorder ${i.assembly}/${i.group}: [${i.labels.join(',')}] occ ${i.occ}`);
    else if (i.kind === 'partial') console.log(`   partial occupancy: ${i.labels.join(',')}`);
    else if (i.kind === 'clash') console.log(`   clashes: ${i.pairs.length} pairs ${i.labels.slice(0,6).join(' ')} between groups: ${i.between.join('; ')}`);
    else if (i.kind === 'fragment') console.log(`   isolated fragment ${i.formula} x${i.count}`);
    else console.log('   ', i.kind);
  }
}
