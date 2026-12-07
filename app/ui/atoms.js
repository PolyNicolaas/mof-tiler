// Atoms mode: opening a CIF, clean-up decisions, selection, drawing options, element colours, pores.
import { element } from '../elements.js';
import { PORE_COLORS } from '../look.js';
import { findPores, poreKinds } from '../pores.js';
import { Structure, readCIF } from '../structure.js';
import { $, S, busy, done, download, idle, inWorker, labelList, nextFrame, progress, toast, v, withBusy } from './core.js';
import { openPanel, setMode, updateEmpty } from './modes.js';
import { applySection } from './viewTools.js';

// ------------------------------------------------------------ structure

export const atomOpts = () => ({
  showHydrogens: $('showH').checked, style: document.querySelector('input[name=style]:checked').value,
  atomScale: +$('atomScale').value, bondRadius: +$('bondRadius').value,
  repeat: [+$('ra').value || 1, +$('rb').value || 1, +$('rc').value || 1],
  showCell: $('showCell').checked, elementColors: S.elementColors,
  pores: $('poShow').checked && poreData && poreData.key === poreKey() ? { list: poreData.pores, kinds: poreData.kinds, colors: PORE_COLORS, opacity: +$('poOp').value } : null,
});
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
  } catch (err) { done(); toast('Could not read this CIF: ' + err.message, 6000); return err; }
  S.sel = new Set(); S.elementColors = {};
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
function issueCard(iss) {
  const div = document.createElement('div');
  div.className = 'issue' + (iss.kind === 'fragment' ? ' opt' : '');
  const btn = (text, fn, cls = '') => {
    const b = document.createElement('button'); b.className = 'btn mini ' + cls; b.textContent = text;
    b.onclick = () => (text === 'Show' ? fn() : edit(`${text}…`, fn)); return b;
  };
  const show = () => { S.sel = new Set(iss.atoms); draw(false); };
  const short = labelList(iss.labels || [], 4);
  let title = '', desc = '', actions = [];
  if (iss.kind === 'disorder') {
    title = `Disorder group ${iss.group}` + (iss.assembly !== '(no assembly)' ? ` · assembly ${iss.assembly}` : '');
    desc = `${iss.atoms.length} atoms, occupancy ${iss.occ}: ${labelList(iss.labels)}`;
    actions = [btn('Show', show),
      btn('Keep these', () => { S.st.acceptAtoms(iss.atoms, 'disorder', `kept group ${iss.group} (${short})`); S.sel.clear(); draw(false); }),
      btn('Remove these', () => { S.st.removeAtoms(iss.atoms, 'disorder', `removed group ${iss.group} (${short})`); S.sel.clear(); draw(false); }, 'warnbtn')];
  } else if (iss.kind === 'partial') {
    title = 'Partial occupancy';
    desc = `${iss.atoms.length} atoms not in a disorder group: ${labelList(iss.labels)}`;
    actions = [btn('Show', show),
      btn('Set to 1', () => { S.st.acceptAtoms(iss.atoms, 'occupancy', `set ${short} to full occupancy`); draw(false); }),
      btn('Remove', () => { S.st.removeAtoms(iss.atoms, 'occupancy', `removed partially occupied ${short}`); S.sel.clear(); draw(false); }, 'warnbtn')];
  } else if (iss.kind === 'clash') {
    title = 'Atoms too close together';
    desc = `${iss.pairs.length} pairs: ${labelList(iss.labels, 6)}` +
      (iss.between.length ? `<br>between disorder groups ${iss.between.join(', ')}` : '') +
      `<br><span class="hint">Delete the wrong atoms${iss.between.length ? ' or resolve the groups above' : ''}, or keep them if the model is right.</span>`;
    actions = [btn('Show', show), btn('Keep as is', () => {
      S.st.ignoreClash = true;
      S.st.history.push({ action: 'clash', detail: `accepted ${iss.pairs.length} short contacts as modelled`, removed: [], changed: [] });
      S.st.analyse(); draw(false);
    })];
  } else if (iss.kind === 'fragment') {
    title = `Loose molecule: ${iss.formula} ×${iss.count}`;
    desc = 'Not bonded to the framework: solvent or a counter-ion? Optional.';
    actions = [btn('Show', show),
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
  ['selLabel', 'selEl', 'selFrag', 'selClear', 'selDelete', 'selFull'].forEach(id => ($(id).disabled = !any));
  $('selinfo').textContent = any
    ? `${S.sel.size} selected: ${labelList([...new Set([...S.sel].map(i => S.st.atoms[i].label))], 5)}`
    : 'Click an atom to select it; shift-click to add.';
  const present = [...new Set(S.st.atoms.map(a => a.el))].sort();
  $('els').innerHTML = '';
  for (const el of present) {
    const l = document.createElement('label');
    l.innerHTML = `<input type="color" value="${S.elementColors[el] || element(el).color}"><span class="mono">${el}</span>`;
    l.querySelector('input').oninput = e => { S.elementColors[el] = e.target.value; v.showStructure(S.st, atomOpts(), S.sel, false); };
    $('els').appendChild(l);
  }
}
// structure edits recompute bonds and checks: show the badge while they run
const edit = (msg, fn) => withBusy(S.st && S.st.atoms.length > 3000 ? `${msg} recomputing bonds for ${S.st.atoms.length.toLocaleString()} atoms` : msg, fn);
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
  S.st.removeAtoms([...S.sel], 'delete', `deleted ${n} selected atoms (${labelList(selLabels(), 4)})`);
  toast(`Deleted ${n} atoms`); S.sel.clear(); draw(false);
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
$('resetColors').onclick = () => { S.elementColors = {}; draw(false); };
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
    return poreData;
  });
}
function showPoreKinds() {
  const box = $('poKinds');
  if (!poreData || poreData.key !== poreKey()) { box.innerHTML = ''; return; }
  box.innerHTML = poreData.kinds.length ? poreData.kinds.map((k, i) => `<div class="row" style="gap:8px"><span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${PORE_COLORS[i % PORE_COLORS.length]}"></span>Ø ${k.d.toFixed(1)} Å <span class="hint">× ${k.count} per cell</span></div>`).join('') +
    `<div class="hint">Grid spacing ${poreData.spacing.toFixed(2)} Å.</div>` : '<div class="hint">No cavity wider than 2.4 Å.</div>';
}
$('poShow').onchange = async () => { if ($('poShow').checked) await computePores(); showPoreKinds(); draw(false); };
$('poOp').oninput = () => draw(false);
export const apiPores = async (o = {}) => {
  if (o.show != null) $('poShow').checked = !!o.show;
  if (o.opacity != null) $('poOp').value = o.opacity;
  const d = $('poShow').checked || o.compute ? await computePores() : poreData;
  showPoreKinds();
  // redraw what is shown: the structure, or the tiles with the framework (and pores) inside
  if (S.mode === 'tiles' && v.data) { v.build(false); await idle(); if (v.opts.showAtoms) v.fitTight(); }
  else draw(false);
  await idle();
  return d ? d.kinds.map(k => ({ diameter: +k.d.toFixed(2), perCell: k.count })) : [];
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
