// Static checks of the web app: every file parses, and every relative import (static, dynamic,
// worker URL) points at a file that exists. Run: node tools/check_app.mjs
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'app');
const files = [];
const walk = d => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) { if (f !== 'vendor' && f !== 'local') walk(p); } else if (/\.m?js$/.test(f)) files.push(p); } };
walk(root);
let bad = 0;
for (const f of files) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { console.log(`syntax: ${path.relative(root, f)}\n${e.stderr}`); bad++; }
  const src = fs.readFileSync(f, 'utf8');
  const refs = [...src.matchAll(/(?:from\s+|import\(\s*|new URL\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)].map(m => m[1]);
  for (const r of refs) {
    if (!fs.existsSync(path.resolve(path.dirname(f), r))) { console.log(`missing: ${path.relative(root, f)} -> ${r}`); bad++; }
  }
}
// the page's element ids used by the code exist in index.html
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
for (const f of files.filter(f => f.includes(`${path.sep}ui${path.sep}`))) {
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/\$\('([A-Za-z][\w-]*)'\)/g)) if (!ids.has(m[1])) { console.log(`no element #${m[1]} (${path.relative(root, f)})`); bad++; }
}
console.log(bad ? `${bad} problem(s) in ${files.length} files` : `ok: ${files.length} files`);
process.exit(bad ? 1 : 0);
