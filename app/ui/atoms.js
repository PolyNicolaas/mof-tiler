// Atoms mode: opening a CIF, clean-up decisions, selection, drawing options, element colours, pores.
import { element } from '../elements.js';
import { PORE_COLORS } from '../look.js';
import { findPores, poreKinds } from '../pores.js';
import { Structure, readCIF } from '../structure.js';
import { $, S, busy, done, download, idle, inWorker, labelList, nextFrame, progress, sym, toast, v, withBusy } from './core.js';
import { openPanel, setMode, updateEmpty } from './modes.js';
import { applySection } from './viewTools.js';

// ------------------------------------------------------------ structure
// colours of the pore kinds (largest first): the person's choices over the defaults
export const poreColors = () => PORE_COLORS.map((c, i) => S.poreColors?.[i] || c);

export const atomOpts = () => ({
  showHydrogens: $('showH').checked, style: document.querySelector('input[name=style]:checked').value,
  atomScale: +$('atomScale').value, bondRadius: +$('bondRadius').value,
  repeat: [+$('ra').value || 1, +$('rb').value || 1, +$('rc').value || 1],
  showCell: $('showCell').checked, elementColors: S.elementColors, elementSizes: S.elementSizes, hiddenElements: [...S.hiddenElements], bondColor: $('bondOne').checked ? $('bondColor').value : null,
  pores: $('poShow').checked && poreData && poreData.key === poreKey() ? { list: poreData.pores, kinds: poreData.kinds, colors: poreColors(), hidden: [...S.poreHidden], opacity: +$('poOp').value, size: +$('poSize').value } : null,
});
// redraw the atoms wherever they are drawn: the structure, or inside the tiles
function redrawAtoms() {
  if (S.mode === 'tiles' && v.data) { v.atomOpts = { ...(v.atomOpts || {}), ...atomOpts() }; v.build(false); } else draw(false);
}
export function draw(reset) {
  if (!S.st) return;
  v.showStructure(S.st, atomOpts(), S.sel, reset);
  refresh();
}
export async function loadCifText(text, name) {
  busy(`Opening ${name}`);
  try {
    let data;
    try { data = await inWorker('readCIF', { text, name }); }
    catch (err) { if (/Worker|module/i.test(err.message)) data = readCIF(text, name, progress).toData(); else throw err; }
    S.st = Structure.fromData(data);
    S.cams = {};                                  // views of an earlier structure do not apply
    // a tiling found from an earlier structure (or opened for another one) belongs to that one:
    // Net and Tiles start again for this structure ('Find the natural tiling'). A tiling file
    // opened for this very structure (same name) stays, so its atoms can be shown inside it.
    if (v.data && (v.data.fromStructure || v.data.name !== S.st.name)) { v.data = null; v.apertures = null; v.shownTiles = []; }
  } catch (err) { done(); toast('Could not read this CIF: ' + err.message, 6000); return err; }
  S.sel = new Set(); S.elementColors = {}; S.elementSizes = {};
  if (S.mode !== 'atoms') setMode('atoms');
  progress(`Drawing ${S.st.atoms.length.toLocaleString()} atoms`); await nextFrame();
  updateEmpty(); draw(true);
  done();
  // pores and a section belong to the structure: redo them for the new one
  if ($('poShow').checked) { await computePores(); showPoreKinds(); draw(false); }
  if (v.section) { S.sectionBase = null; applySection(); }
  if (S.st.unresolved) { S.openStep = null; openPanel('clean'); }
}
async function loadCifFile(f) {
  if (!f) return;
  await loadCifText(await f.text(), f.name);
}
$('cif').onchange = e => loadCifFile(e.target.files[0]);
$('cif2').onchange = e => loadCifFile(e.target.files[0]);
$('mOpenCif').onclick = () => $('cif').click();
function summaryHTML() {
  const els = {}; for (const a of S.st.atoms) els[a.el] = (els[a.el] || 0) + 1;
  const p = S.st.cellParams;
  return `<b style="color:var(--ink)">${S.st.name || S.st.source}</b><br><span class="mono">${S.st.source}</span><br>` +
    `${S.st.atoms.length} atoms · ${Object.entries(els).map(([e, n]) => `${e}<sub>${n}</sub>`).join(' ')}<br>` +
    `${S.st.spacegroup || ''} · a ${p[0]}, b ${p[1]}, c ${p[2]} Å · ${p[3]}°, ${p[4]}°, ${p[5]}°` +
    (S.st.warnings?.length ? `<div class="banner warn" style="margin-top:8px">${S.st.warnings.join('<br>')}</div>` : '');
}
const ICON_WARN = '<svg class="ic" viewBox="0 0 24 24"><path d="M12 4l9 16H3z M12 10v4 M12 17h.01"/></svg>';
const ICON_INFO = '<svg class="ic" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0 M12 11v5 M12 8h.01"/></svg>';
// where an issue's atoms are: the places to look at one by one (each clash pair; for the other
// kinds, each bonded cluster of the issue's atoms), as atom indices
function issueSpots(iss) {
  if (iss.kind === 'clash') return iss.pairs.map(p => [p.i, p.j]);
  const set = new Set(iss.atoms), adj = new Map(iss.atoms.map(i => [i, []]));
  for (const b of S.st.bonds) if (set.has(b.i) && set.has(b.j) && b.i !== b.j) { adj.get(b.i).push(b.j); adj.get(b.j).push(b.i); }
  const seen = new Set(), spots = [];
  for (const s of iss.atoms) {
    if (seen.has(s)) continue;
    const q = [s]; seen.add(s);
    for (let k = 0; k < q.length; k++) for (const w of adj.get(q[k])) if (!seen.has(w)) { seen.add(w); q.push(w); }
    spots.push(q);
  }
  return spots;
}
// the atoms of a spot as drawn (each wrapped into the first cell, as the drawing does), and their
// nearest copies to the first one, so a pair across a cell face is still framed together
function spotPoints(idx) {
  const A = S.st.atoms, wrapF = f => f.map(x => x - Math.floor(x));
  const f0 = wrapF(A[idx[0]].frac);
  return idx.map(i => S.st.cart(f0.map((x, d) => { const df = A[i].frac[d] - A[idx[0]].frac[d]; return x + df - Math.round(df); })));
}
// Show: select the issue's atoms and move in on the first place they are; ‹ › step through the
// rest. The cards are made again on every redraw, so where you are is kept here, by issue.
const issueKey = iss => `${iss.kind}:${iss.group ?? ''}:${iss.assembly ?? ''}:${iss.atoms.length}:${iss.atoms[0]}`;
let spotAt = { key: null, k: 0, n: 0, spots: null };
function showIssue(iss, k = 0) {
  const key = issueKey(iss);
  if (spotAt.key !== key) spotAt = { key, k: 0, spots: issueSpots(iss), shownH: spotAt.shownH, shownEls: spotAt.shownEls || [] };
  const n = spotAt.spots.length; if (!n) return;
  spotAt.k = (k + n) % n; spotAt.n = n;
  // atoms that are not drawn (hydrogens, hidden elements) are drawn while you look at them
  const els = new Set(iss.atoms.map(i => S.st.atoms[i].el)), shown = [];
  if (els.has('H') && !$('showH').checked) { $('showH').checked = $('vShowH').checked = true; spotAt.shownH = true; shown.push('hydrogens'); }
  for (const el of els) if (S.hiddenElements.has(el)) { S.hiddenElements.delete(el); spotAt.shownEls.push(el); shown.push(el); }
  S.sel = new Set(iss.atoms); draw(false);
  v.focusOn(spotPoints(spotAt.spots[spotAt.k]), iss.kind === 'clash' ? 5 : 4);
  toast(`${spotAt.k + 1} of ${n}` + (shown.length ? `: ${shown.join(', ')} drawn while you look (they were hidden)` : '') +
    '. Atoms in front are cut away; the view goes back when the item is resolved, or press Fit.', 4000);
}
// the item looked at is resolved (or the structure changed): back to the whole view, and hide
// again what Show drew
function endShow() {
  const was = spotAt; spotAt = { key: null, k: 0, n: 0, spots: null };
  if (was.shownH) { $('showH').checked = $('vShowH').checked = false; }
  for (const el of was.shownEls || []) S.hiddenElements.add(el);
  if (was.shownH || (was.shownEls || []).length) v.showStructure(S.st, atomOpts(), S.sel, false);
  v.fitTight();
}
function impactText(ch) {
  const im = ch.impact;
  return im.atoms ? `cuts the framework: ${im.atoms} atoms in ${im.pieces} piece${im.pieces > 1 ? 's' : ''} left hanging, so the net changes`
    : 'keeps the framework whole';
}
function issueCard(iss) {
  const div = document.createElement('div');
  div.className = 'issue' + (iss.kind === 'fragment' ? ' opt' : '');
  const btn = (text, fn, cls = '') => {
    const b = document.createElement('button'); b.className = 'btn mini ' + cls; b.textContent = text;
    b.onclick = () => (text === 'Show' ? fn() : edit(`${text}…`, fn)); return b;
  };
  // ‹ 1 of 96 ›: step through the places where the issue's atoms are (after Show)
  const nav = { box: document.createElement('span'), label: document.createElement('span') };
  const here = spotAt.key === issueKey(iss);
  nav.box.className = 'spotnav'; nav.box.hidden = !(here && spotAt.n > 1);
  if (here) nav.label.textContent = `${spotAt.k + 1} of ${spotAt.n}`;
  const step = (txt, d, tip) => { const b = document.createElement('button'); b.className = 'btn mini'; b.textContent = txt; b.title = tip; b.onclick = () => showIssue(iss, spotAt.k + d); return b; };
  nav.box.append(step('‹', -1, 'The place before'), nav.label, step('›', 1, 'The next place'));
  const show = () => showIssue(iss, here ? spotAt.k : 0);
  const short = labelList(iss.labels || [], 4);
  let title = '', desc = '', actions = [];
  if (iss.kind === 'disorder') {
    // in plain words: what the atoms are, that they are one of several positions, and where the
    // CIF's own group and assembly names come in
    const allH = iss.atoms.every(i => S.st.atoms[i].el === 'H'), what = allH ? 'hydrogens' : 'atoms';
    title = `Disordered ${what}: one of the alternative positions` +
      ` <span class="hint" style="font-weight:400">CIF group ${iss.group}${iss.assembly !== '(no assembly)' ? `, assembly ${iss.assembly}` : ''}</span>`;
    desc = `${iss.atoms.length} ${what} with occupancy ${iss.occ}: ${labelList(iss.labels)}. ` +
      (+iss.group < 0 ? 'A negative group sits on a symmetry element: the copies symmetry makes of it are the other positions. '
        : 'The other positions are the other groups of this assembly. ') +
      '<b>Keep these</b> keeps this position, at full occupancy; <b>Remove these</b> removes it.' +
      (allH && !$('showH').checked ? ' <span class="hint">Hydrogens are not drawn now; Show draws them while you look.</span>' : '');
    actions = [btn('Show', show), nav.box,
      btn('Keep these', () => {
        // a group on a symmetry element holds every orientation at once: keep one of them
        const extra = (+iss.group < 0 ? S.st.secondOrientation(iss.atoms) || [] : []).map(i => S.st.atoms[i]);
        S.st.acceptAtoms(iss.atoms, 'disorder', `kept disordered ${what} ${short} (CIF group ${iss.group})`);
        if (extra.length) S.st.removeAtoms(extra.map(a => S.st.atoms.indexOf(a)).filter(i => i >= 0), 'disorder', `removed ${extra.length} atoms: the symmetry-made second orientation (one kept)`);
        S.sel.clear(); draw(false);
      }),
      btn('Remove these', () => { S.st.removeAtoms(iss.atoms, 'disorder', `removed disordered ${what} ${short} (CIF group ${iss.group})`); S.sel.clear(); draw(false); }, 'warnbtn')];
  } else if (iss.kind === 'partial') {
    title = 'Partial occupancy';
    desc = `${iss.atoms.length} atoms not in a disorder group: ${labelList(iss.labels)}`;
    actions = [btn('Show', show), nav.box,
      btn('Set to 1', () => { S.st.acceptAtoms(iss.atoms, 'occupancy', `set ${short} to full occupancy`); draw(false); }),
      btn('Remove', () => { S.st.removeAtoms(iss.atoms, 'occupancy', `removed partially occupied ${short}`); S.sel.clear(); draw(false); }, 'warnbtn')];
  } else if (iss.kind === 'clash') {
    title = iss.strain ? 'Atoms too close together: strain in the model' : 'Atoms too close together';
    const groups = iss.groups || [];
    // what removing each side of each pair would do to the framework, worked out beforehand
    const lines = groups.slice(0, 3).map(g => `<div class="clashgrp"><span class="mono">${g.key}</span> <span class="hint">× ${g.count}, from ${g.dMin.toFixed(2)} Å</span><br>` +
      g.choices.map(ch => `<span class="${ch.impact.atoms ? 'bad' : 'good'}">${ch.merge ? `Merging the two copies of ${ch.label}` : `Removing ${ch.label}`} ${impactText(ch)}.</span>`).join('<br>') + '</div>').join('');
    desc = `${iss.pairs.length} pairs: ${labelList(iss.labels, 6)}` +
      (iss.between.length ? `<br>between disorder groups ${iss.between.join(', ')}` : '') + lines +
      (groups.length > 3 ? `<div class="hint">and ${groups.length - 3} more pairs of sites.</div>` : '') +
      `<span class="hint">${iss.strain
        ? 'Every way of removing these atoms cuts links of the net, so they are not wrong positions: the model is strained here (common in modelled or poorly resolved linkers). Keep them as they are.'
        : `Remove the side that keeps the framework whole${iss.between.length ? ', or resolve the groups above' : ''}; keep them if the model is right.`}</span>`;
    const keep = btn('Keep as is', () => {
      S.st.ignoreClash = true;
      S.st.history.push({ action: 'clash', detail: `accepted ${iss.pairs.length} short contacts as modelled`, removed: [], changed: [] });
      S.st.analyse(); draw(false);
    }, iss.strain ? 'primary' : '');
    // one button per side that keeps the framework whole (for one pair of sites; with several,
    // deleting by hand after Show)
    const removers = groups.length === 1 ? groups[0].choices.filter(ch => !ch.impact.atoms).map(ch =>
      btn(ch.merge ? `Merge ${ch.label}` : `Remove ${ch.label}`, () => {
        S.st.removeAtoms(ch.atoms, 'clash', ch.merge ? `merged ${ch.atoms.length} doubled copies of ${ch.label}` : `removed ${ch.atoms.length} × ${ch.label} (too close to ${groups[0].choices.find(c => c !== ch)?.label || 'its pair'})`);
        S.sel.clear(); draw(false);
      }, 'warnbtn')) : [];
    actions = [btn('Show', show), nav.box, ...removers, keep];
  } else if (iss.kind === 'fragment') {
    title = `Loose molecule: ${iss.formula} ×${iss.count}`;
    desc = 'Not bonded to the framework: solvent or a counter-ion? Optional.';
    actions = [btn('Show', show), nav.box,
      btn('Remove all', () => { S.st.removeAtoms(iss.atoms, 'fragment', `removed ${iss.count}× ${iss.formula}`); S.sel.clear(); draw(false); }, 'warnbtn')];
  } else if (iss.kind === 'noframework') {
    title = 'No periodic framework found';
    desc = 'Bonds may be missing; check the cell and the atom types.';
  }
  div.innerHTML = `<div class="t">${iss.kind === 'fragment' ? ICON_INFO : ICON_WARN}${title}</div><div style="font-size:calc(13px * var(--text))">${desc}</div>`;
  const row = document.createElement('div'); row.className = 'row';
  actions.forEach(a => row.appendChild(a)); div.appendChild(row);
  return div;
}
function refresh() {
  $('summary').innerHTML = summaryHTML();
  const iss = S.st.issues || [], n = S.st.unresolved;
  $('cleanDot').hidden = false; $('cleanDot').classList.toggle('ok', !n);
  $('suggestCard').hidden = !n && !iss.some(i => i.kind === 'fragment');
  document.dispatchEvent(new Event('mof:empty'));      // the tiling button follows the clean-up
  $('banner').innerHTML = n
    ? `<div class="banner warn">${n} item${n > 1 ? 's need' : ' needs'} your decision before topology analysis.</div>`
    : `<div class="banner ok">Ready: no disorder, partial occupancy or clashes left.</div>`;
  if (spotAt.key && !iss.some(i => issueKey(i) === spotAt.key)) endShow();
  $('issues').innerHTML = ''; iss.forEach(i => $('issues').appendChild(issueCard(i)));
  $('hist').innerHTML = S.st.history.map(h => `<li>${h.action}: ${h.detail}</li>`).join('') || '<span class="hint">None yet.</span>';
  $('histN').textContent = S.st.history.length || '';
  $('undo').disabled = !S.st.history.length;
  $('saveCif').disabled = false; $('mSaveCif').setAttribute('aria-disabled', 'false');
  $('exportHint').textContent = n ? `${n} item${n > 1 ? 's are' : ' is'} still unresolved.` : 'All problems resolved.';
  if (S.mode === 'atoms') {
    $('chip').hidden = false; $('chip').classList.toggle('warn', !!n);
    $('chip').textContent = `${S.st.name} · ${S.st.atoms.length} atoms` + (n ? ` · ${n} to resolve` : '');
  }
  const any = S.sel.size > 0;
  ['selLabel', 'selEl', 'selFrag', 'selClear', 'selDelete', 'selFull', 'selSize', 'selColor'].forEach(id => ($(id).disabled = !any));
  $('selinfo').textContent = any
    ? `${S.sel.size} selected: ${labelList([...new Set([...S.sel].map(i => S.st.atoms[i].label))], 5)}`
    : 'Click an atom to select it; shift-click to add; double-click for its whole element.';
  // size and colour of the selected elements (the first one's, when there are several)
  if (any) {
    const el0 = S.st.atoms[[...S.sel][0]].el;
    $('selSize').value = S.elementSizes[el0] || 1; $('selSizeOut').textContent = `${(+$('selSize').value).toFixed(2)}×`;
    $('selColor').value = S.elementColors[el0] || element(el0).color;
  }
  const present = [...new Set(S.st.atoms.map(a => a.el))].sort();
  $('els').innerHTML = '';
  for (const el of present) {
    const l = document.createElement('label');
    l.innerHTML = `<input type="checkbox" title="draw ${el}" ${S.hiddenElements.has(el) ? '' : 'checked'}><input type="color" value="${S.elementColors[el] || element(el).color}"><span class="mono">${el}</span>` +
      `<input type="number" class="elsize" min="0.2" max="4" step="0.1" value="${S.elementSizes[el] || 1}" title="Size of the ${el} balls, times the usual">`;
    l.querySelector('.elsize').onchange = e => { setElementSize([el], +e.target.value); };
    l.querySelector('input[type=color]').oninput = e => { S.elementColors[el] = e.target.value; redrawAtoms(); };
    l.querySelector('input[type=checkbox]').onchange = e => { if (e.target.checked) S.hiddenElements.delete(el); else S.hiddenElements.add(el); redrawAtoms(); };
    $('els').appendChild(l);
  }
}
// structure edits recompute bonds and checks: show the badge while they run
const edit = (msg, fn) => withBusy(S.st && S.st.atoms.length > 3000 ? `${msg} recomputing bonds for ${S.st.atoms.length.toLocaleString()} atoms` : msg, fn);
// ball size per element (1: the usual); in Atoms, inside tiles and on crystal surfaces
function setElementSize(els, f) {
  f = Math.min(4, Math.max(0.2, +f || 1));
  for (const el of els) { if (Math.abs(f - 1) < 1e-6) delete S.elementSizes[el]; else S.elementSizes[el] = f; }
  redrawAtoms();
}
// double-click an atom: select every atom of its element (shift: add them to the selection)
v.onDoublePick = (i, e) => {
  if (S.mode !== 'atoms' || !S.st || i == null) return;
  const el = S.st.atoms[i].el, all = S.st.atoms.map((a, k) => k).filter(k => S.st.atoms[k].el === el);
  S.sel = e.shiftKey ? new Set([...S.sel, ...all]) : new Set(all);
  draw(false);
  toast(`${all.length} ${el} atoms selected: set their size and colour in the toolbar below`, 3500);
};
const selElements = () => [...new Set([...S.sel].map(i => S.st.atoms[i].el))];
$('selSize').oninput = () => { $('selSizeOut').textContent = `${(+$('selSize').value).toFixed(2)}×`; setElementSize(selElements(), +$('selSize').value); };
$('selColor').oninput = () => { for (const el of selElements()) S.elementColors[el] = $('selColor').value; redrawAtoms(); };
v.onPick = (i, e) => {
  if (S.mode !== 'atoms' || !S.st) return;
  if (i === null) { if (!e.shiftKey) S.sel.clear(); }
  else if (e.shiftKey) S.sel.has(i) ? S.sel.delete(i) : S.sel.add(i);
  else S.sel = new Set([i]);
  draw(false);
};
const selWhere = f => { S.sel = new Set(S.st.atoms.map((a, i) => i).filter(f)); draw(false); };
const selLabels = () => [...new Set([...S.sel].map(i => S.st.atoms[i].label))];
$('selLabel').onclick = () => { const L = new Set(selLabels()); selWhere(i => L.has(S.st.atoms[i].label)); };
$('selEl').onclick = () => { const E = new Set([...S.sel].map(i => S.st.atoms[i].el)); selWhere(i => E.has(S.st.atoms[i].el)); };
$('selFrag').onclick = () => withBusy('Finding the fragment', () => {
  const keep = new Set(S.st.fragments().filter(f => f.atoms.some(i => S.sel.has(i))).flatMap(f => f.atoms));
  selWhere(i => keep.has(i));
});
$('selClear').onclick = () => { S.sel.clear(); draw(false); };
const delSel = () => {
  if (!S.sel.size) return;
  const n = S.sel.size;
  // look first at what the deletion does to the framework: cutting links changes the net
  const im = S.st.deletionImpact([...S.sel]);
  S.st.removeAtoms([...S.sel], 'delete', `deleted ${n} selected atoms (${labelList(selLabels(), 4)})` +
    (im.atoms ? `; this cut the framework (${im.atoms} atoms in ${im.pieces} pieces left hanging)` : ''));
  if (im.atoms) toast(`Deleted ${n} atoms. This cut the framework: ${im.atoms} atoms in ${im.pieces} piece${im.pieces > 1 ? 's' : ''} now hang loose, so the net and tiling will change. Undo: ⌘Z / Ctrl+Z.`, 12000);
  else toast(`Deleted ${n} atoms`);
  S.sel.clear(); draw(false);
};
$('selDelete').onclick = () => edit('Deleting…', delSel);
$('selFull').onclick = () => edit('Updating…', () => { S.st.acceptAtoms([...S.sel], 'occupancy', `set ${labelList(selLabels(), 4)} to full occupancy`); draw(false); });
const undo = () => { if (!S.st?.history.length) return; edit('Undoing…', () => { const h = S.st.undo(); toast(`Undid: ${h.detail}`); S.sel.clear(); draw(false); }); };
$('undo').onclick = undo;
document.addEventListener('keydown', e => {
  if (e.target.matches('input, select, textarea')) return;
  if ((e.metaKey || e.ctrlKey) && e.key === 'z' && S.mode === 'atoms') { e.preventDefault(); undo(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && S.mode === 'atoms' && S.sel.size) edit('Deleting…', delSel);
  if (e.key === 'Escape') openPanel(null);
});
['showH', 'showCell', 'atomScale', 'bondRadius'].forEach(id => ($(id).oninput = () => {
  $('vShowH').checked = $('showH').checked; $('vShowCell').checked = $('showCell').checked; draw(false);
}));
$('vShowH').onchange = () => { $('showH').checked = $('vShowH').checked; draw(false); };
$('vShowCell').onchange = () => { $('showCell').checked = $('vShowCell').checked; draw(false); };
document.querySelectorAll('input[name=style]').forEach(r => (r.onchange = () => withBusy('Redrawing', () => draw(false))));
['ra', 'rb', 'rc'].forEach(id => ($(id).onchange = () => withBusy('Drawing the unit cells', () => draw('keep'))));
$('resetColors').onclick = () => { S.elementColors = {}; S.elementSizes = {}; S.hiddenElements = new Set(); $('bondOne').checked = false; draw(false); };
$('bondOne').onchange = () => redrawAtoms();
$('bondColor').oninput = () => { $('bondOne').checked = true; redrawAtoms(); };
const saveCif = () => S.st && download(S.st.toCIF(), (S.st.source || 'structure').replace(/\.cif$/i, '') + '_cleaned.cif', 'chemical/x-cif');
$('saveCif').onclick = saveCif; $('mSaveCif').onclick = saveCif;
// ------------------------------------------------------------ pores
let poreData = null;        // {key, pores, kinds}
// the pores shown now (for the methods text), or null
export function shownPores() {
  return $('poShow').checked && poreData && poreData.key === poreKey() ? { kinds: poreData.kinds, spacing: poreData.spacing } : null;
}
// the pores found for the open structure (null if not found yet); ensurePores finds them
export const currentPores = () => (poreData && poreData.key === poreKey() ? poreData : null);
export const ensurePores = () => computePores();
function poreKey() { return S.st ? `${S.st.name}:${S.st.atoms.length}:${S.st.history.length}` : ''; }
async function computePores() {
  if (!S.st) return null;
  if (poreData?.key === poreKey()) return poreData;
  return withBusy('Finding the pores', async () => {
    await nextFrame();
    const r = findPores(S.st, {}, progress);
    poreData = { key: poreKey(), pores: r.pores, kinds: poreKinds(r.pores), spacing: r.spacing };
    S.poreHidden = new Set();
    return poreData;
  });
}
function showPoreKinds() {
  const box = $('poKinds');
  if (!poreData || poreData.key !== poreKey()) { box.innerHTML = ''; return; }
  const pc = poreColors();
  // once the tiling is found from this structure, which cage each pore kind sits in
  let cages = null; try { cages = S.poreCages?.(); } catch { cages = null; }
  box.innerHTML = poreData.kinds.length ? poreData.kinds.map((k, i) => `<label class="check" style="gap:8px"><input type="checkbox" data-pk="${i}" ${S.poreHidden.has(i) ? '' : 'checked'}><input type="color" data-pc="${i}" value="${pc[i % pc.length]}" style="width:22px;height:18px;padding:0;border:0">Ø ${k.d.toFixed(1)} Å <span class="hint">× ${k.count} per cell${cages?.[i] ? ` · in ${sym(cages[i])}` : ''}</span></label>`).join('') +
    `<div class="hint">Found on a ${poreData.spacing.toFixed(2)} Å grid, then refined off it.</div>` : '<div class="hint">No cavity wider than 2.4 Å.</div>';
  box.querySelectorAll('input[data-pk]').forEach(el => (el.onchange = () => { const k = +el.dataset.pk; if (el.checked) S.poreHidden.delete(k); else S.poreHidden.add(k); redrawPores(); }));
  box.querySelectorAll('input[data-pc]').forEach(el => (el.oninput = () => { S.poreColors = poreColors(); S.poreColors[+el.dataset.pc] = el.value; redrawPores(); }));
}
// redraw wherever the pores are shown: the structure, or the tiles with the framework inside
async function redrawPores() {
  if (S.mode === 'tiles' && v.data) { v.atomOpts = { ...(v.atomOpts || {}), ...atomOpts() }; S.onPoresChanged?.(); v.build(false); }
  else draw(false);
  await idle();
}
$('poShow').onchange = async () => { if ($('poShow').checked) await computePores(); showPoreKinds(); draw(false); };
$('poOp').oninput = () => draw(false);
$('poSize').oninput = () => draw(false);
export const apiPores = async (o = {}) => {
  if (o.show != null) $('poShow').checked = !!o.show;
  if (o.opacity != null) $('poOp').value = o.opacity;
  if (o.size != null) $('poSize').value = o.size;
  if (o.colors) S.poreColors = PORE_COLORS.map((c, i) => o.colors[i] || S.poreColors?.[i] || c);
  const d = $('poShow').checked || o.compute || o.hidden ? await computePores() : poreData;
  // after the pores are found (finding them resets what is hidden)
  if (o.hidden) S.poreHidden = new Set(o.hidden);
  showPoreKinds();
  // redraw what is shown: the structure, or the tiles with the framework (and pores) inside
  if (S.mode === 'tiles' && v.data) { v.atomOpts = { ...(v.atomOpts || {}), ...atomOpts() }; S.onPoresChanged?.(); v.build(false); await idle(); if (v.opts.showAtoms) v.fitTight(); }
  else draw(false);
  await idle();
  const pc = poreColors();
  return d ? d.kinds.map((k, i) => ({ i, diameter: +k.d.toFixed(2), perCell: k.count, color: pc[i % pc.length], shown: $('poShow').checked && !S.poreHidden.has(i) })) : [];
};

// the usual clean-up in one go (Structure.suggestedCleanup); every step is in the edit list
export function suggestedCleanup({ keepH = $('cuKeepH').checked } = {}) {
  if (!S.st) return [];
  let did = [];
  return edit('Applying the suggested clean-up…', () => {
    did = S.st.suggestedCleanup({ keepH }); S.sel.clear(); draw(false);
    toast(did.length ? `${did.length} edits: ${did.slice(0, 3).join('; ')}${did.length > 3 ? '…' : ''}` : 'Nothing to clean up.', 6000);
    return did;
  });
}
$('suggestBtn').onclick = () => suggestedCleanup();
