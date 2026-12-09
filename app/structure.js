// Crystal structures for mof-tiler: CIF reading, symmetry expansion, bonds,
// and detection of the problems a person must resolve before topology analysis
// (disorder, partial occupancy, clashes, isolated fragments).
//
// Nothing here changes the structure on its own: detect* functions only report;
// edits happen through Structure methods called from the clean-up panel, and
// each edit is recorded in structure.history for provenance and undo.

import { element, normalizeSymbol } from './elements.js';

// ------------------------------------------------------------------ CIF tokens

function tokenize(text) {
  const toks = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith(';')) {                       // multi-line text field
      const buf = [line.slice(1)];
      for (i++; i < lines.length && !lines[i].startsWith(';'); i++) buf.push(lines[i]);
      toks.push({ v: buf.join('\n'), q: true });
      continue;
    }
    let j = 0;
    while (j < line.length) {
      const c = line[j];
      if (c === ' ' || c === '\t') { j++; continue; }
      if (c === '#') break;
      if ((c === "'" || c === '"')) {
        // quote ends at the same quote followed by whitespace or end of line
        let k = j + 1;
        while (k < line.length && !(line[k] === c && (k + 1 === line.length || /\s/.test(line[k + 1])))) k++;
        toks.push({ v: line.slice(j + 1, k), q: true });
        j = k + 1; continue;
      }
      let k = j;
      while (k < line.length && !/\s/.test(line[k])) k++;
      toks.push({ v: line.slice(j, k), q: false });
      j = k;
    }
  }
  return toks;
}

// returns [{ name, items: {tag: value}, loops: [{tags:[], rows:[[...]]}] }]
export function parseCIFBlocks(text) {
  const toks = tokenize(text);
  const blocks = [];
  let blk = null;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const low = t.q ? '' : t.v.toLowerCase();
    if (low.startsWith('data_')) { blk = { name: t.v.slice(5), items: {}, loops: [] }; blocks.push(blk); continue; }
    if (!blk) continue;
    if (low === 'loop_') {
      const tags = [];
      while (i + 1 < toks.length && !toks[i + 1].q && toks[i + 1].v.startsWith('_')) tags.push(toks[++i].v.toLowerCase());
      const vals = [];
      while (i + 1 < toks.length) {
        const n = toks[i + 1];
        const nl = n.q ? '' : n.v.toLowerCase();
        if (!n.q && (n.v.startsWith('_') || nl === 'loop_' || nl.startsWith('data_') || nl.startsWith('save_'))) break;
        vals.push(toks[++i].v);
      }
      const rows = [];
      for (let k = 0; k + tags.length <= vals.length; k += tags.length) rows.push(vals.slice(k, k + tags.length));
      blk.loops.push({ tags, rows });
      continue;
    }
    if (!t.q && t.v.startsWith('_')) {
      const tag = t.v.toLowerCase();
      if (i + 1 < toks.length) blk.items[tag] = toks[++i].v;
    }
  }
  return blocks;
}

const num = s => {
  if (s === undefined || s === null) return NaN;
  const m = String(s).match(/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/);
  return m ? parseFloat(m[0]) : NaN;
};
// empty CIF values: missing, '.', '?' or blank (also as a ;-delimited text field holding only '?')
const isNull = s => s === undefined || ['.', '?', ''].includes(String(s).trim());

// "x+1/2,-y,z" -> {R: 3x3, t: [3]}
export function parseSymop(s) {
  const parts = s.replace(/\s/g, '').toLowerCase().split(',');
  if (parts.length !== 3) throw new Error(`bad symmetry operator '${s}'`);
  const R = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], t = [0, 0, 0];
  parts.forEach((p, row) => {
    const terms = p.match(/[+-]?[^+-]+/g) || [];
    for (const term of terms) {
      const sign = term.startsWith('-') ? -1 : 1;
      const body = term.replace(/^[+-]/, '');
      const ax = body.match(/[xyz]/);
      if (ax) {
        const coef = body.replace(/[xyz]/, '').replace('*', '');
        const c = coef === '' ? 1 : (coef.includes('/') ? coef.split('/').reduce((a, b) => a / b) : parseFloat(coef));
        R[row]['xyz'.indexOf(ax[0])] += sign * c;
      } else {
        t[row] += sign * (body.includes('/') ? body.split('/').reduce((a, b) => a / b) : parseFloat(body));
      }
    }
  });
  return { R, t };
}

function cellMatrix(a, b, c, al, be, ga) {
  const d = Math.PI / 180;
  const ca = Math.cos(al * d), cb = Math.cos(be * d), cg = Math.cos(ga * d), sg = Math.sin(ga * d);
  const v = Math.sqrt(1 - ca * ca - cb * cb - cg * cg + 2 * ca * cb * cg);
  // columns are a, b, c in Cartesian coordinates (a along x)
  return [[a, b * cg, c * cb], [0, b * sg, c * (ca - cb * cg) / sg], [0, 0, c * v / sg]];
}

const wrap = x => x - Math.floor(x);

// ------------------------------------------------------------------ Structure

export class Structure {
  // plain data for passing between the page and the background worker
  toData() {
    const { name, cell, cellParams, atoms, spacegroup, source, bonds, issues, warnings, history, ignoreClash, listedBonds, cifFormula } = this;
    return { name, cell, cellParams, atoms, spacegroup, source, bonds, issues, warnings, history, ignoreClash, listedBonds, cifFormula };
  }
  // the cell vectors a, b, c as rows (Cartesian); this.cell holds them as columns
  cellRows() { return [0, 1, 2].map(k => this.cell.map(r => r[k])); }
    static fromData(d) {
    const st = Object.create(Structure.prototype);
    Object.assign(st, d);
    st.history = d.history || [];
    st.nextId = d.atoms.reduce((m, a) => Math.max(m, a.id), 0) + 1;
    return st;
  }

  constructor({ name, cell, cellParams, atoms, spacegroup, source, listedBonds = [], cifFormula = null }) {
    this.name = name;
    this.cifFormula = cifFormula;     // {element: count} per cell from _chemical_formula_sum × Z, if given
    this.listedBonds = listedBonds;   // [{a, b, d}] from the CIF's _geom_bond loop (site labels)
    this.cell = cell;                 // 3x3, columns a, b, c
    this.cellParams = cellParams;     // [a, b, c, alpha, beta, gamma]
    this.atoms = atoms;               // [{id, label, el, frac:[3], occ, assembly, group, site}]
    this.spacegroup = spacegroup;
    this.source = source;
    this.history = [];                // [{action, detail, removed:[atoms]}]
    this.nextId = atoms.reduce((m, a) => Math.max(m, a.id), 0) + 1;
    this.computeBonds();
  }

  cart(f) {
    const M = this.cell;
    return [0, 1, 2].map(i => M[i][0] * f[0] + M[i][1] * f[1] + M[i][2] * f[2]);
  }

  // shortest periodic vector from atom i to atom j: {d, shift}
  minImage(fi, fj) {
    const df = [0, 1, 2].map(k => fj[k] - fi[k]);
    const s = df.map(x => -Math.round(x));
    let best = null;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const sh = [s[0] + x, s[1] + y, s[2] + z];
      const v = this.cart([df[0] + sh[0], df[1] + sh[1], df[2] + sh[2]]);
      const d = Math.hypot(...v);
      if (!best || d < best.d) best = { d, shift: sh };
    }
    return best;
  }

  // periodic neighbour search on a cell grid; calls fn(i, j, d, shift) for pairs within rmax
  forPairs(rmax, fn) {
    const A = this.atoms, n = A.length;
    const len = [0, 1, 2].map(k => Math.hypot(this.cell[0][k], this.cell[1][k], this.cell[2][k]));
    const nb = len.map(l => Math.max(1, Math.floor(l / rmax)));
    const bins = new Map();
    const key = (a, b, c) => `${a},${b},${c}`;
    A.forEach((at, i) => {
      const f = at.frac.map(wrap);
      const k = key(...f.map((x, d) => Math.min(nb[d] - 1, Math.floor(x * nb[d]))));
      if (!bins.has(k)) bins.set(k, []);
      bins.get(k).push(i);
    });
    // how many bins to look across (cells can be skewed)
    const reach = nb.map(b => Math.min(b, 2));
    for (let i = 0; i < n; i++) {
      const fi = A[i].frac.map(wrap);
      const bi = fi.map((x, d) => Math.min(nb[d] - 1, Math.floor(x * nb[d])));
      const seen = new Set();
      for (let dx = -reach[0]; dx <= reach[0]; dx++) for (let dy = -reach[1]; dy <= reach[1]; dy++) for (let dz = -reach[2]; dz <= reach[2]; dz++) {
        const bb = [bi[0] + dx, bi[1] + dy, bi[2] + dz];
        const wrapped = bb.map((b, d) => ((b % nb[d]) + nb[d]) % nb[d]);
        const lst = bins.get(key(...wrapped)) || [];
        const cellShift = bb.map((b, d) => Math.floor(b / nb[d]));
        for (const j of lst) {
          if (j < i) continue;
          if (j === i && (cellShift[0] < 0 || (cellShift[0] === 0 && (cellShift[1] < 0 || (cellShift[1] === 0 && cellShift[2] <= 0))))) continue;
          const fj = A[j].frac.map(wrap);
          const sh = cellShift;
          const v = this.cart([fj[0] + sh[0] - fi[0], fj[1] + sh[1] - fi[1], fj[2] + sh[2] - fi[2]]);
          const d = Math.hypot(...v);
          if (d < 1e-6 || d > rmax) continue;
          const k = `${j}|${sh}`;
          if (seen.has(k)) continue;
          seen.add(k);
          // translate shift back to unwrapped fractional coordinates
          const s = [0, 1, 2].map(q => sh[q] + Math.floor(A[i].frac[q]) - Math.floor(A[j].frac[q]));
          fn(i, j, d, s);
        }
      }
    }
  }

  // Bonds by distance (covalent radii + tol), plus bonds the CIF lists in its _geom_bond
  // loop (matched by site labels and length): refined models can have long, strained
  // bonds in disordered linkers (NU-1301: C-C 1.8-2.0 A) that distance alone misses.
  computeBonds(tol = 0.40) {
    const rmaxEl = Math.max(...this.atoms.map(a => element(a.el).radius));
    const listed = new Map();
    let dmax = 0;
    for (const { a, b, d } of this.listedBonds || []) {
      for (const k of [a + '\u0000' + b, b + '\u0000' + a]) (listed.get(k) || listed.set(k, []).get(k)).push(d);
      dmax = Math.max(dmax, d);
    }
    this.bonds = []; this._core = null;
    this.forPairs(Math.max(2 * rmaxEl + tol, dmax + 0.05), (i, j, d, shift) => {
      const ri = element(this.atoms[i].el).radius, rj = element(this.atoms[j].el).radius;
      if (d < ri + rj + tol && d > 0.4) { this.bonds.push({ i, j, shift, d }); return; }
      const L = listed.get(this.atoms[i].site + '\u0000' + this.atoms[j].site);
      if (L && d > 0.4 && L.some(x => Math.abs(x - d) < 0.03)) this.bonds.push({ i, j, shift, d, listed: true });
    });
  }

  // connected components with periodicity: finite fragments are candidates for solvent / ions
  fragments() {
    const n = this.atoms.length, adj = Array.from({ length: n }, () => []);
    for (const b of this.bonds) { adj[b.i].push([b.j, b.shift]); adj[b.j].push([b.i, b.shift.map(x => -x)]); }
    const comp = new Array(n).fill(-1), off = new Array(n);
    const out = [];
    for (let s = 0; s < n; s++) {
      if (comp[s] >= 0) continue;
      const c = out.length, members = [s], loops = [];
      comp[s] = c; off[s] = [0, 0, 0];
      for (let q = 0; q < members.length; q++) {
        const u = members[q];
        for (const [v, sh] of adj[u]) {
          const o = [0, 1, 2].map(k => off[u][k] + sh[k]);
          if (comp[v] < 0) { comp[v] = c; off[v] = o; members.push(v); }
          else if (o.some((x, k) => x !== off[v][k])) loops.push(o.map((x, k) => x - off[v][k]));
        }
      }
      // periodicity = rank of the translation lattice of the component
      out.push({ atoms: members, dim: rank(loops) });
    }
    return out;
  }

  // The framework's core: the heavy atoms that carry the periodic net. Bonds that are bridges
  // (taking one away splits the graph) are set aside; what stays joined by the other bonds falls
  // into blocks, and the core is every block with a ring that runs round the crystal (a loop
  // with a lattice translation). Hydrogens, substituents, rings that hang by one bond and loose
  // molecules are not in it; linkers bonded at two or more ends are. Returns a Uint8Array,
  // 1 = not in the core. without: atom indices to leave out first (what a deletion would do).
  core(without = null) {
    const n = this.atoms.length, out = new Uint8Array(n).fill(1);
    const heavy = i => this.atoms[i].el !== 'H' && !(without && without.has(i));
    const E = this.bonds.filter(b => heavy(b.i) && heavy(b.j));
    const adj = Array.from({ length: n }, () => []);
    E.forEach((b, e) => { adj[b.i].push(e); adj[b.j].push(e); });
    // bridges (Tarjan, without recursion)
    const disc = new Int32Array(n).fill(-1), low = new Int32Array(n), bridge = new Uint8Array(E.length);
    let t = 0;
    for (let s = 0; s < n; s++) {
      if (disc[s] >= 0 || !heavy(s)) continue;
      disc[s] = low[s] = t++;
      const st = [[s, -1, 0]];
      while (st.length) {
        const top = st[st.length - 1], u = top[0];
        if (top[2] < adj[u].length) {
          const e = adj[u][top[2]++]; if (e === top[1]) continue;
          const w = E[e].i === u ? E[e].j : E[e].i;
          if (disc[w] < 0) { disc[w] = low[w] = t++; st.push([w, e, 0]); } else low[u] = Math.min(low[u], disc[w]);
        } else {
          st.pop();
          if (st.length) { const p = st[st.length - 1][0]; low[p] = Math.min(low[p], low[u]); if (low[u] > disc[p]) bridge[top[1]] = 1; }
        }
      }
    }
    // blocks joined by the other bonds; a block is periodic when a loop in it has a translation
    const seen = new Uint8Array(n), off = new Array(n);
    for (let s = 0; s < n; s++) {
      if (seen[s] || !heavy(s)) continue;
      const members = [s]; seen[s] = 1; off[s] = [0, 0, 0];
      let periodic = false;
      for (let q = 0; q < members.length; q++) {
        const u = members[q];
        for (const e of adj[u]) {
          if (bridge[e]) continue;
          const b = E[e], fwd = b.i === u, w = fwd ? b.j : b.i;
          const o = [0, 1, 2].map(k => off[u][k] + (fwd ? b.shift[k] : -b.shift[k]));
          if (!seen[w]) { seen[w] = 1; off[w] = o; members.push(w); }
          else if (!periodic && o.some((x, k) => x !== off[w][k])) periodic = true;
        }
      }
      if (periodic) for (const i of members) out[i] = 0;
    }
    return out;
  }
  // What deleting these atoms would do to the framework: the atoms of the core that would be
  // left hanging (no longer between two links) and in how many pieces. {atoms: 0} means the
  // framework stays whole (e.g. deleting one of two alternative positions); anything more means
  // links of the net are cut, and the tiling changes.
  deletionImpact(indices) {
    const del = new Set(indices);
    const before = this._core || (this._core = this.core()), after = this.core(del);
    const lost = [];
    for (let i = 0; i < this.atoms.length; i++) if (!before[i] && after[i] && !del.has(i)) lost.push(i);
    const L = new Set(lost), adj = new Map(lost.map(i => [i, []]));
    for (const { i, j } of this.bonds) if (L.has(i) && L.has(j) && i !== j) { adj.get(i).push(j); adj.get(j).push(i); }
    let pieces = 0; const seen = new Set();
    for (const s of lost) {
      if (seen.has(s)) continue; pieces++;
      const q = [s]; seen.add(s);
      while (q.length) for (const w of adj.get(q.pop())) if (!seen.has(w)) { seen.add(w); q.push(w); }
    }
    return { atoms: lost.length, pieces };
  }

  // ---------------------------------------------------------------- problems
  analyse() {
    const issues = [];
    // disorder assemblies / groups
    const groups = new Map();
    this.atoms.forEach((a, i) => {
      if (isNull(a.group) && isNull(a.assembly)) return;
      const asm = isNull(a.assembly) ? '(no assembly)' : a.assembly;
      if (!groups.has(asm)) groups.set(asm, new Map());
      const g = isNull(a.group) ? '.' : a.group;
      if (!groups.get(asm).has(g)) groups.get(asm).set(g, []);
      groups.get(asm).get(g).push(i);
    });
    for (const [asm, gs] of groups) for (const [g, idx] of gs) {
      issues.push({ kind: 'disorder', assembly: asm, group: g, atoms: idx,
        labels: [...new Set(idx.map(i => this.atoms[i].label))],
        occ: Math.max(...idx.map(i => this.atoms[i].occ)) });
    }
    // partial occupancy not covered by disorder tags
    const tagged = new Set([...groups.values()].flatMap(g => [...g.values()].flat()));
    const partial = this.atoms.map((a, i) => i).filter(i => this.atoms[i].occ < 0.999 && !tagged.has(i));
    if (partial.length) issues.push({ kind: 'partial', atoms: partial,
      labels: [...new Set(partial.map(i => this.atoms[i].label))] });
    // clashes: much closer than bonded
    const clashes = [];
    this.forPairs(2.0, (i, j, d) => {
      const ri = element(this.atoms[i].el).radius, rj = element(this.atoms[j].el).radius;
      if (d < 0.6 * (ri + rj)) clashes.push({ i, j, d });
    });
    if (clashes.length && !this.ignoreClash) {
      const tag = i => { const a = this.atoms[i]; return isNull(a.group) ? null : `${isNull(a.assembly) ? '' : a.assembly + ':'}${a.group}`; };
      const between = new Set();
      for (const { i, j } of clashes) { const a = tag(i), b = tag(j); if (a && b && a !== b) between.add([a, b].sort().join(' vs ')); }
      // by pair of site labels: what deleting each side would do to the framework. When every
      // way of deleting cuts links of the net, the short contacts are strain in the model (as in
      // NU-1301's modelled linkers), not wrong atoms: keeping them is the right call.
      const byPair = new Map();
      for (const c of clashes) {
        const [p, q] = [c.i, c.j].sort((x, y) => this.atoms[x].label < this.atoms[y].label ? -1 : this.atoms[x].label > this.atoms[y].label ? 1 : x - y);
        const key = this.atoms[p].label + '–' + this.atoms[q].label;
        if (!byPair.has(key)) byPair.set(key, { key, a: this.atoms[p].label, b: this.atoms[q].label, ia: new Set(), ib: new Set(), pairs: [], dMin: Infinity });
        const g = byPair.get(key); g.ia.add(p); g.ib.add(q); g.pairs.push(c); g.dMin = Math.min(g.dMin, c.d);
      }
      const groups = [...byPair.values()].sort((x, y) => y.pairs.length - x.pairs.length).slice(0, 6).map(g => {
        // the same site twice (copies made by symmetry): one of each pair goes
        const choices = g.a === g.b ? [{ label: g.a, atoms: [...g.ib], merge: true }]
          : [{ label: g.a, atoms: [...g.ia] }, { label: g.b, atoms: [...g.ib] }];
        for (const ch of choices) ch.impact = this.deletionImpact(ch.atoms);
        return { key: g.key, count: g.pairs.length, dMin: g.dMin, atoms: [...new Set(g.pairs.flatMap(c => [c.i, c.j]))], choices,
          strain: choices.every(ch => ch.impact.atoms > 0) };
      });
      issues.push({ kind: 'clash', pairs: clashes, atoms: [...new Set(clashes.flatMap(c => [c.i, c.j]))],
        labels: [...new Set(clashes.map(c => [this.atoms[c.i].label, this.atoms[c.j].label].sort().join('–')))],
        between: [...between], groups, strain: groups.length > 0 && groups.every(g => g.strain) });
    }
    // isolated fragments (finite molecules next to a periodic framework)
    const fr = this.fragments();
    const periodic = fr.filter(f => f.dim > 0);
    const finite = fr.filter(f => f.dim === 0);
    if (periodic.length && finite.length) {
      const byFormula = new Map();
      for (const f of finite) {
        const fm = formula(f.atoms.map(i => this.atoms[i].el));
        if (!byFormula.has(fm)) byFormula.set(fm, []);
        byFormula.get(fm).push(...f.atoms);
      }
      for (const [fm, idx] of byFormula) issues.push({ kind: 'fragment', formula: fm, atoms: idx,
        count: finite.filter(f => formula(f.atoms.map(i => this.atoms[i].el)) === fm).length });
    }
    if (!periodic.length) issues.push({ kind: 'noframework', atoms: [] });
    this.issues = issues;
    return issues;
  }

  // ---------------------------------------------------------------- edits (human-driven)
  // Every edit records what it changed so it can be undone and listed in the output CIF.
  removeAtoms(indices, action, detail) {
    const del = new Set(indices);
    const removed = this.atoms.filter((_, i) => del.has(i));
    this.atoms = this.atoms.filter((_, i) => !del.has(i));
    this.history.push({ action, detail, removed, changed: [] });
    this.computeBonds(); this.analyse();
  }
  // mark atoms as an ordered, fully occupied part of the model
  acceptAtoms(indices, action, detail) {
    const changed = indices.map(i => {
      const a = this.atoms[i];
      return { atom: a, occ: a.occ, group: a.group, assembly: a.assembly };
    });
    for (const i of indices) { const a = this.atoms[i]; a.occ = 1; a.group = '.'; a.assembly = '.'; }
    this.history.push({ action, detail, removed: [], changed });
    this.analyse();
  }
  // The usual clean-up, as ordinary edits (listed and undone one by one like a person's):
  // disorder groups in order of occupancy, each kept unless it clashes with atoms kept already
  // (then it is the alternative and removed); partial occupancy outside groups kept at
  // >= 0.5 and removed below; then loose molecules (solvent, counter-ions) removed. Clashes
  // that remain are left for a person to decide. With keepH, hydrogens are never removed: those
  // in a dropped group, at low occupancy or not bonded are kept at full occupancy (CIFs often put
  // hydroxyl or water hydrogens on disordered or half-occupied sites). Returns what was done.
  // A negative group (PART -n) is disordered about a symmetry element: after expansion it holds
  // every orientation at once (ZIF-8's methyl hydrogens: two sets of three on each methyl).
  // Returns the atoms (indices) of the other orientations, so one is left: atoms too close to
  // coexist are linked and each linked set is 2-coloured, the CIF's own atom keeping its place.
  // null when the orientations cannot be told apart this way.
  secondOrientation(atomIdx) {
    const isH = a => a.el === 'H' || a.el === 'D';
    const at = atomIdx.map(i => this.atoms[i]);
    const tooClose = (a, b) => {
      const d = this.minImage(a.frac, b.frac).d;
      return isH(a) && isH(b) ? d < 1.25 : d < 0.75 * (element(a.el).radius + element(b.el).radius);
    };
    const nb = at.map((a, i) => at.map((b, j) => (j !== i && tooClose(a, b) ? j : -1)).filter(j => j >= 0));
    const colour = new Array(at.length).fill(-1);
    for (let s0 = 0; s0 < at.length; s0++) {
      if (colour[s0] >= 0 || !nb[s0].length) continue;
      colour[s0] = 0; const queue = [s0];
      while (queue.length) { const i = queue.shift(); for (const j of nb[i]) { if (colour[j] < 0) { colour[j] = 1 - colour[i]; queue.push(j); } else if (colour[j] === colour[i]) return null; } }
    }
    return atomIdx.filter((_, i) => colour[i] === 1);
  }
  suggestedCleanup({ removeLoose = true, keepH = false } = {}) {
    const did = [];
    const partner = new Map();
    this.forPairs(2.0, (i, j, d) => {
      const ri = element(this.atoms[i].el).radius, rj = element(this.atoms[j].el).radius;
      if (d < 0.6 * (ri + rj)) { (partner.get(i) || partner.set(i, new Set()).get(i)).add(j); (partner.get(j) || partner.set(j, new Set()).get(j)).add(i); }
    });
    // with keepH a group carrying hydrogens wins a near tie (within 0.1), so an O-H is kept whole
    // instead of a bare O beside a stranded H
    // (a group number counts as one, even when a CIF splits it across assemblies, as UiO-66's
    // O2B and H2B are)
    const all = this.issues.filter(x => x.kind === 'disorder');
    const hGroups = new Set(all.filter(g => g.atoms.some(i => this.atoms[i].el === 'H' || this.atoms[i].el === 'D')).map(g => g.group));
    const rank = g => g.occ + (keepH && hGroups.has(g.group) ? 0.1 : 0);
    const groups = all.sort((a, b) => rank(b) - rank(a));
    const kept = new Set(), keep = [], drop = [];
    for (const g of groups) {
      if (g.atoms.some(i => [...(partner.get(i) || [])].some(j => kept.has(j)))) drop.push(g);
      else { keep.push(g); g.atoms.forEach(i => kept.add(i)); }
    }
    const name = g => `the disordered atoms of CIF group ${g.group}${g.assembly !== '(no assembly)' ? `, assembly ${g.assembly}` : ''} (occupancy ${g.occ})`;
    const objs = g => g.atoms.map(i => this.atoms[i]);
    const idx = atoms => atoms.map(a => this.atoms.indexOf(a)).filter(i => i >= 0);
    const isH = a => a.el === 'H' || a.el === 'D';
    const savedH = [];                                    // hydrogens kept with keepH
    const sift = atoms => keepH ? atoms.filter(a => !isH(a) || (savedH.push(a), false)) : atoms;
    const dropAtoms = drop.map(g => sift(objs(g)));
    const partial = this.issues.find(x => x.kind === 'partial');
    const pKeep = partial ? partial.atoms.filter(i => this.atoms[i].occ >= 0.5).map(i => this.atoms[i]) : [];
    const pDrop = partial ? sift(partial.atoms.filter(i => this.atoms[i].occ < 0.5).map(i => this.atoms[i])) : [];
    // a negative group (PART -n) is disordered about a symmetry element: after expansion it holds
    // every orientation at once (ZIF-8's methyl hydrogens: two sets of three on each methyl).
    // Keep one orientation: link atoms too close to coexist and 2-colour each linked set.
    const symCopies = [];
    for (const g of keep.filter(g => String(g.group).trim().startsWith('-'))) {
      const extra = this.secondOrientation(g.atoms);
      if (extra) symCopies.push(...extra.map(i => this.atoms[i]));
      else did.push(`could not separate the orientations of ${name(g)}: decide it by hand`);
    }
    for (const g of keep) { this.acceptAtoms(g.atoms, 'suggested', `kept ${name(g)}`); did.push(`kept ${name(g)}`); }
    drop.forEach((g, k) => { this.removeAtoms(idx(dropAtoms[k]), 'suggested', `removed ${name(g)}: it overlaps a kept group`); did.push(`removed ${name(g)}`); });
    if (symCopies.length) {
      this.removeAtoms(idx(symCopies), 'suggested', `removed ${symCopies.length} atoms: the symmetry-made second orientation of a disordered group (one orientation kept)`);
      did.push(`removed ${symCopies.length} atoms of a second orientation made by symmetry (one kept)`);
    }
    if (pKeep.length) { this.acceptAtoms(idx(pKeep), 'suggested', `set ${pKeep.length} partially occupied atoms (>= 0.5) to full occupancy`); did.push(`kept ${pKeep.length} partially occupied atoms`); }
    if (pDrop.length) { this.removeAtoms(idx(pDrop), 'suggested', `removed ${pDrop.length} atoms with occupancy below 0.5`); did.push(`removed ${pDrop.length} low-occupancy atoms`); }
    if (removeLoose) for (const f of this.issues.filter(x => x.kind === 'fragment')) {
      const fr = this.issues.find(x => x.kind === 'fragment' && x.formula === f.formula);
      if (!fr) continue;
      if (keepH && fr.atoms.every(i => isH(this.atoms[i]))) { savedH.push(...fr.atoms.map(i => this.atoms[i])); continue; }
      this.removeAtoms(fr.atoms, 'suggested', `removed ${fr.count}× ${fr.formula} not bonded to the framework`);
      did.push(`removed ${fr.count}× loose ${fr.formula}`);
    }
    const hs = [...new Set(savedH)].filter(a => this.atoms.includes(a));
    if (hs.length) {
      this.acceptAtoms(idx(hs), 'suggested', `kept ${hs.length} hydrogens from disordered or partly occupied sites, at full occupancy`);
      did.push(`kept ${hs.length} hydrogens (disordered or partly occupied sites)`);
    }
    return did;
  }
  undo() {
    const h = this.history.pop();
    if (!h) return null;
    if (h.action === 'clash') this.ignoreClash = false;
    this.atoms.push(...h.removed);
    for (const c of h.changed) Object.assign(c.atom, { occ: c.occ, group: c.group, assembly: c.assembly });
    this.computeBonds(); this.analyse();
    return h;
  }
  get unresolved() {
    return (this.issues || []).filter(i => ['disorder', 'partial', 'clash'].includes(i.kind)).length;
  }

  toCIF() {
    const p = this.cellParams;
    const lines = [`data_${this.name.replace(/\s+/g, '_')}_cleaned`,
      `# Cleaned with mof-tiler from ${this.source || 'input'}; edits made by the user:`,
      ...this.history.map(h => `#   ${h.action}: ${h.detail}`),
      `_cell_length_a ${p[0]}`, `_cell_length_b ${p[1]}`, `_cell_length_c ${p[2]}`,
      `_cell_angle_alpha ${p[3]}`, `_cell_angle_beta ${p[4]}`, `_cell_angle_gamma ${p[5]}`,
      `_symmetry_space_group_name_H-M 'P 1'`, 'loop_', '_symmetry_equiv_pos_as_xyz', 'x,y,z',
      'loop_', '_atom_site_label', '_atom_site_type_symbol',
      '_atom_site_fract_x', '_atom_site_fract_y', '_atom_site_fract_z', '_atom_site_occupancy'];
    const count = {}, labels = [];
    for (const a of this.atoms) {
      count[a.el] = (count[a.el] || 0) + 1;
      labels.push(`${a.el}${count[a.el]}`);
      lines.push(`${labels.at(-1)} ${a.el} ${a.frac.map(x => wrap(x).toFixed(6)).join(' ')} ${a.occ.toFixed(3)}`);
    }
    // the bonds shown in the app, so topology analysis uses exactly these (mof-tiler reads them with Bonding.Input)
    // With each bond, which copy of its second atom it reaches (the standard symmetry code, n_555
    // = this cell): an atom bonded to two copies of the same atom (a small cell, or a net drawn
    // from node centres) is otherwise read as one bond. Shifts are for the wrapped positions.
    const shifts = this.bonds.map(b => [0, 1, 2].map(q => b.shift[q] + Math.floor(this.atoms[b.j].frac[q]) - Math.floor(this.atoms[b.i].frac[q])));
    const coded = shifts.every(s => s.every(x => Math.abs(x) <= 4));
    lines.push('# bonds: mof-tiler (as shown in the app)', 'loop_', '_geom_bond_atom_site_label_1', '_geom_bond_atom_site_label_2', '_geom_bond_distance',
               ...(coded ? ['_geom_bond_site_symmetry_2'] : []));
    this.bonds.forEach((b, k) => lines.push(`${labels[b.i]} ${labels[b.j]} ${b.d.toFixed(4)}` + (coded ? ` 1_${shifts[k].map(x => 5 + x).join('')}` : '')));
    return lines.join('\n') + '\n';
  }
}

function formula(els) {
  const c = {};
  for (const e of els) c[e] = (c[e] || 0) + 1;
  const order = Object.keys(c).sort((a, b) => (a === 'C' ? -1 : b === 'C' ? 1 : a === 'H' ? -1 : b === 'H' ? 1 : a.localeCompare(b)));
  return order.map(e => e + (c[e] > 1 ? c[e] : '')).join('');
}

function rank(vecs) {
  const M = vecs.map(v => v.slice()).filter(v => v.some(x => x !== 0));
  let r = 0;
  for (let col = 0; col < 3 && r < M.length; col++) {
    let piv = M.findIndex((v, i) => i >= r && Math.abs(v[col]) > 1e-9);
    if (piv < 0) continue;
    [M[r], M[piv]] = [M[piv], M[r]];
    for (let i = 0; i < M.length; i++) if (i !== r) {
      const f = M[i][col] / M[r][col];
      for (let k = 0; k < 3; k++) M[i][k] -= f * M[r][k];
    }
    r++;
  }
  return r;
}

// ------------------------------------------------------------------ reading

export function readCIF(text, sourceName = 'input.cif', progress = () => {}) {
  progress('Reading the file');
  const blocks = parseCIFBlocks(text);
  const blk = blocks.find(b => b.loops.some(l => l.tags.includes('_atom_site_fract_x'))) || blocks[0];
  if (!blk) throw new Error('no data block found');
  const it = blk.items;
  const cellParams = ['_cell_length_a', '_cell_length_b', '_cell_length_c', '_cell_angle_alpha', '_cell_angle_beta', '_cell_angle_gamma'].map(k => num(it[k]));
  if (cellParams.some(isNaN)) throw new Error('cell parameters missing');
  const cell = cellMatrix(...cellParams);

  const opLoop = blk.loops.find(l => l.tags.some(t => t === '_symmetry_equiv_pos_as_xyz' || t === '_space_group_symop_operation_xyz'));
  let ops = [{ R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] }];
  const warnings = [];
  if (opLoop) {
    const col = opLoop.tags.findIndex(t => t === '_symmetry_equiv_pos_as_xyz' || t === '_space_group_symop_operation_xyz');
    ops = opLoop.rows.map(r => parseSymop(r[col]));
  } else {
    const hm = it['_symmetry_space_group_name_h-m'] || it['_space_group_name_h-m_alt'] || '';
    if (hm && hm.replace(/[\s_']/g, '').toUpperCase() !== 'P1')
      warnings.push(`no symmetry operators listed for space group ${hm}; atoms are used as given`);
  }

  const al = blk.loops.find(l => l.tags.includes('_atom_site_fract_x'));
  const col = t => al.tags.indexOf(t);
  const cL = col('_atom_site_label'), cT = col('_atom_site_type_symbol');
  const cx = col('_atom_site_fract_x'), cy = col('_atom_site_fract_y'), cz = col('_atom_site_fract_z');
  const cO = col('_atom_site_occupancy'), cA = col('_atom_site_disorder_assembly'), cG = col('_atom_site_disorder_group');
  const sites = al.rows.map(r => ({
    label: cL >= 0 ? r[cL] : (cT >= 0 ? r[cT] : 'X'),
    el: normalizeSymbol(cT >= 0 && !isNull(r[cT]) ? r[cT] : r[cL]),
    frac: [num(r[cx]), num(r[cy]), num(r[cz])],
    occ: cO >= 0 && !isNull(r[cO]) ? num(r[cO]) : 1,
    assembly: cA >= 0 ? r[cA] : '.', group: cG >= 0 ? r[cG] : '.',
  })).filter(s => s.frac.every(x => !isNaN(x)));

  // expand by symmetry, merging images closer than 0.05 Å
  progress(`Applying ${ops.length} symmetry operations to ${sites.length} sites`);
  const atoms = [];
  const tmp = new Structure({ name: '', cell, cellParams, atoms: [], spacegroup: '', source: '' });
  const close = (g, f) => {        // fast duplicate test: wrapped fractional difference, then Cartesian
    const d = [0, 1, 2].map(k => { const x = f[k] - g[k]; return x - Math.round(x); });
    if (Math.abs(d[0]) > 0.02 || Math.abs(d[1]) > 0.02 || Math.abs(d[2]) > 0.02) return false;
    return Math.hypot(...tmp.cart(d)) < 0.05;
  };
  let id = 1;
  for (const s of sites) {
    const images = [];
    for (const { R, t } of ops) {
      const f = [0, 1, 2].map(i => wrap(R[i][0] * s.frac[0] + R[i][1] * s.frac[1] + R[i][2] * s.frac[2] + t[i]));
      if (images.some(g => close(g, f))) continue;
      images.push(f);
    }
    images.forEach((f, k) => atoms.push({ id: id++, label: s.label, el: s.el, frac: f, occ: s.occ,
      assembly: s.assembly, group: s.group, site: s.label }));
  }
  const named = ['_chemical_name_common', '_chemical_name_systematic'].map(k => it[k]).find(x => !isNull(x));
  const ccdc = !isNull(it['_database_code_depnum_ccdc_archive']) ? it['_database_code_depnum_ccdc_archive'] : null;
  // a data block that is only a database number (COD, CSD) names nothing: the file name does better
  const fileName = sourceName ? String(sourceName).replace(/\.cif$/i, '') : '';
  const name = String(named || ccdc || (blk.name && !/^\d+$/.test(blk.name) ? blk.name : '') || fileName || blk.name || 'structure').trim();
  const bl = blk.loops.find(l => l.tags.includes('_geom_bond_atom_site_label_1'));
  const listedBonds = [];
  if (bl) {
    const b1 = bl.tags.indexOf('_geom_bond_atom_site_label_1'), b2 = bl.tags.indexOf('_geom_bond_atom_site_label_2');
    const bd = bl.tags.indexOf('_geom_bond_distance');
    if (b2 >= 0 && bd >= 0) for (const r of bl.rows) {
      const d = num(r[bd]);
      if (!isNaN(d)) listedBonds.push({ a: r[b1], b: r[b2], d });
    }
  }
  progress(`Finding bonds between ${atoms.length} atoms`);
  // the CIF's own formula per cell (_chemical_formula_sum × Z), to check the atoms against
  let cifFormula = null;
  const fs = it['_chemical_formula_sum'], Z = num(it['_cell_formula_units_z']);
  if (!isNull(fs) && Z > 0) {
    cifFormula = {};
    for (const m of String(fs).matchAll(/([A-Z][a-z]?)\s*([0-9.]*)/g)) cifFormula[m[1]] = Math.round((m[2] ? +m[2] : 1) * Z * 100) / 100;
  }
  const st = new Structure({ name: String(name).trim(), cell, cellParams, atoms, listedBonds, cifFormula,
    spacegroup: it['_symmetry_space_group_name_h-m'] || it['_space_group_name_h-m_alt'] || '', source: sourceName });
  const extra = st.bonds.filter(b => b.listed);
  if (extra.length) {
    const kinds = [...new Map(extra.map(b => {
      const k = [st.atoms[b.i].site, st.atoms[b.j].site].sort().join('–');
      return [k, `${k} ${b.d.toFixed(2)} Å`];
    })).values()];
    warnings.push(`${extra.length} bonds longer than usual were taken from the file's bond list ` +
      `(${kinds.slice(0, 6).join(', ')}${kinds.length > 6 ? ', …' : ''}). ` +
      `They are often strained bonds in disordered parts; check them, and delete atoms if one is wrong.`);
  }
  st.warnings = warnings;
  progress('Checking for disorder, clashes and loose molecules');
  st.analyse();
  return st;
}
