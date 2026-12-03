// mof-tiler · the page: reads the controls, hands plain values to the viewer and the structure, draws the result.
import { Viewer } from './viewer.js';
import { readCIF } from './structure.js';
import { element } from './elements.js';

const v = new Viewer(document.getElementById('view'));
window.mofTiler = v;            // headless rendering and the agent drive this object
const $ = id => document.getElementById(id);
const toast = (t, ms = 2500) => {
  $('toast').textContent = t; $('toast').hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => ($('toast').hidden = true), ms);
};
const download = (data, name, type) => {
  const a = document.createElement('a');
  a.href = String(data).startsWith('data:') ? data : URL.createObjectURL(new Blob([data], { type }));
  a.download = name; a.click();
};
const labelList = (l, n = 8) => l.slice(0, n).join(', ') + (l.length > n ? ` … (+${l.length - n})` : '');

// ------------------------------------------------------------ rail, mode and panel
const TITLES = {
  open: ['Open', 'a CIF'], clean: ['Clean up', 'you decide every change'], size: ['Size', 'unit cells'],
  atoms: ['Atoms', 'how they are drawn'], colors: ['Colours', 'by element'], export: ['Export', ''],
  scene: ['Tiling', 'from the engine'], types: ['Tiles', 'kinds of tile'], cluster: ['Cluster', 'what is shown'],
  style: ['Style', 'tiles and outlines'], texport: ['Export', ''],
};
let mode = 'atoms', openStep = null;
function setMode(m) {
  mode = m; document.body.dataset.mode = m;
  document.querySelectorAll('.mode').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  openPanel(null);
  if (m === 'atoms') { if (st) draw(true); else $('chip').hidden = true; }
  else if (v.data) { v.build(true); showTilingChip(); } else $('chip').hidden = true;
  updateEmpty();
}
function openPanel(step) {
  openStep = step && openStep !== step ? step : null;
  document.querySelectorAll('.step').forEach(b => b.classList.toggle('open', b.dataset.step === openStep));
  $('panel').hidden = !openStep;
  document.querySelectorAll('.page').forEach(p => (p.hidden = p.dataset.page !== openStep));
  if (openStep) { $('panelTitle').textContent = TITLES[openStep][0]; $('panelHint').textContent = TITLES[openStep][1]; }
}
document.querySelectorAll('.mode').forEach(b => (b.onclick = () => setMode(b.dataset.mode)));
document.querySelectorAll('.step').forEach(b => (b.onclick = () => openPanel(b.dataset.step)));
$('panelClose').onclick = () => openPanel(null);
function updateEmpty() {
  const has = mode === 'atoms' ? !!st : !!v.data;
  $('empty').hidden = has;
  $('view').style.visibility = has ? 'visible' : 'hidden';
}
document.querySelectorAll('details.viewmenu').forEach(d => d.addEventListener('toggle', () => {
  if (d.open) document.querySelectorAll('details.viewmenu').forEach(o => o !== d && (o.open = false));
}));
document.addEventListener('click', e => {
  if (!e.target.closest('details.viewmenu')) document.querySelectorAll('details.viewmenu').forEach(d => (d.open = false));
});

// ------------------------------------------------------------ structure
let st = null, sel = new Set(), elementColors = {};
const atomOpts = () => ({
  showHydrogens: $('showH').checked, style: document.querySelector('input[name=style]:checked').value,
  atomScale: +$('atomScale').value, bondRadius: +$('bondRadius').value,
  repeat: [+$('ra').value || 1, +$('rb').value || 1, +$('rc').value || 1],
  showCell: $('showCell').checked, elementColors,
});
function draw(reset) {
  if (!st) return;
  v.opts.background = $('background').value; v.opts.transparent = $('transparent').checked;
  v.showStructure(st, atomOpts(), sel, reset);
  refresh();
}
async function loadCifText(text, name) {
  try { st = readCIF(text, name); }
  catch (err) { toast('Could not read this CIF: ' + err.message, 6000); return; }
  sel = new Set(); elementColors = {};
  if (mode !== 'atoms') setMode('atoms');
  updateEmpty(); draw(true);
  if (st.unresolved) openPanel('clean');
}
async function loadCifFile(f) {
  if (!f) return;
  toast(`Reading ${f.name}…`, 60000);
  await new Promise(r => setTimeout(r, 30));
  await loadCifText(await f.text(), f.name);
  $('toast').hidden = true;
}
$('cif').onchange = e => loadCifFile(e.target.files[0]);
$('cif2').onchange = e => loadCifFile(e.target.files[0]);
$('mOpenCif').onclick = () => $('cif').click();

function summaryHTML() {
  const els = {}; for (const a of st.atoms) els[a.el] = (els[a.el] || 0) + 1;
  const p = st.cellParams;
  return `<b style="color:var(--ink)">${st.name || st.source}</b><br><span class="mono">${st.source}</span><br>` +
    `${st.atoms.length} atoms · ${Object.entries(els).map(([e, n]) => `${e}<sub>${n}</sub>`).join(' ')}<br>` +
    `${st.spacegroup || ''} · a ${p[0]}, b ${p[1]}, c ${p[2]} Å · ${p[3]}°, ${p[4]}°, ${p[5]}°` +
    (st.warnings?.length ? `<div class="banner warn" style="margin-top:8px">${st.warnings.join('<br>')}</div>` : '');
}

const ICON_WARN = '<svg class="ic" viewBox="0 0 24 24"><path d="M12 4l9 16H3z M12 10v4 M12 17h.01"/></svg>';
const ICON_INFO = '<svg class="ic" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0 M12 11v5 M12 8h.01"/></svg>';
function issueCard(iss) {
  const div = document.createElement('div');
  div.className = 'issue' + (iss.kind === 'fragment' ? ' opt' : '');
  const btn = (text, fn, cls = '') => {
    const b = document.createElement('button'); b.className = 'btn mini ' + cls; b.textContent = text; b.onclick = fn; return b;
  };
  const show = () => { sel = new Set(iss.atoms); draw(false); };
  const short = labelList(iss.labels || [], 4);
  let title = '', desc = '', actions = [];
  if (iss.kind === 'disorder') {
    title = `Disorder group ${iss.group}` + (iss.assembly !== '(no assembly)' ? ` · assembly ${iss.assembly}` : '');
    desc = `${iss.atoms.length} atoms, occupancy ${iss.occ}: ${labelList(iss.labels)}`;
    actions = [btn('Show', show),
      btn('Keep these', () => { st.acceptAtoms(iss.atoms, 'disorder', `kept group ${iss.group} (${short})`); sel.clear(); draw(false); }),
      btn('Remove these', () => { st.removeAtoms(iss.atoms, 'disorder', `removed group ${iss.group} (${short})`); sel.clear(); draw(false); }, 'warnbtn')];
  } else if (iss.kind === 'partial') {
    title = 'Partial occupancy';
    desc = `${iss.atoms.length} atoms not in a disorder group: ${labelList(iss.labels)}`;
    actions = [btn('Show', show),
      btn('Set to 1', () => { st.acceptAtoms(iss.atoms, 'occupancy', `set ${short} to full occupancy`); draw(false); }),
      btn('Remove', () => { st.removeAtoms(iss.atoms, 'occupancy', `removed partially occupied ${short}`); sel.clear(); draw(false); }, 'warnbtn')];
  } else if (iss.kind === 'clash') {
    title = 'Atoms too close together';
    desc = `${iss.pairs.length} pairs: ${labelList(iss.labels, 6)}` +
      (iss.between.length ? `<br>between disorder groups ${iss.between.join(', ')}` : '') +
      `<br><span class="hint">Delete the wrong atoms${iss.between.length ? ' or resolve the groups above' : ''}, or keep them if the model is right.</span>`;
    actions = [btn('Show', show), btn('Keep as is', () => {
      st.ignoreClash = true;
      st.history.push({ action: 'clash', detail: `accepted ${iss.pairs.length} short contacts as modelled`, removed: [], changed: [] });
      st.analyse(); draw(false);
    })];
  } else if (iss.kind === 'fragment') {
    title = `Loose molecule: ${iss.formula} ×${iss.count}`;
    desc = 'Not bonded to the framework: solvent or a counter-ion? Optional.';
    actions = [btn('Show', show),
      btn('Remove all', () => { st.removeAtoms(iss.atoms, 'fragment', `removed ${iss.count}× ${iss.formula}`); sel.clear(); draw(false); }, 'warnbtn')];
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
  const iss = st.issues || [], n = st.unresolved;
  $('cleanDot').hidden = false; $('cleanDot').classList.toggle('ok', !n);
  $('banner').innerHTML = n
    ? `<div class="banner warn">${n} item${n > 1 ? 's need' : ' needs'} your decision before topology analysis.</div>`
    : `<div class="banner ok">Ready: no disorder, partial occupancy or clashes left.</div>`;
  $('issues').innerHTML = ''; iss.forEach(i => $('issues').appendChild(issueCard(i)));
  $('hist').innerHTML = st.history.map(h => `<li>${h.action}: ${h.detail}</li>`).join('') || '<span class="hint">None yet.</span>';
  $('histN').textContent = st.history.length || '';
  $('undo').disabled = !st.history.length;
  $('saveCif').disabled = false; $('mSaveCif').setAttribute('aria-disabled', 'false');
  $('exportHint').textContent = n ? `${n} item${n > 1 ? 's are' : ' is'} still unresolved.` : 'All problems resolved.';
  $('chip').hidden = false; $('chip').classList.toggle('warn', !!n);
  $('chip').textContent = `${st.name} · ${st.atoms.length} atoms` + (n ? ` · ${n} to resolve` : '');
  const any = sel.size > 0;
  ['selLabel', 'selEl', 'selFrag', 'selClear', 'selDelete', 'selFull'].forEach(id => ($(id).disabled = !any));
  $('selinfo').textContent = any
    ? `${sel.size} selected: ${labelList([...new Set([...sel].map(i => st.atoms[i].label))], 5)}`
    : 'Click an atom to select it; shift-click to add.';
  const present = [...new Set(st.atoms.map(a => a.el))].sort();
  $('els').innerHTML = '';
  for (const el of present) {
    const l = document.createElement('label');
    l.innerHTML = `<input type="color" value="${elementColors[el] || element(el).color}"><span class="mono">${el}</span>`;
    l.querySelector('input').oninput = e => { elementColors[el] = e.target.value; v.showStructure(st, atomOpts(), sel, false); };
    $('els').appendChild(l);
  }
}

v.onPick = (i, e) => {
  if (mode !== 'atoms' || !st) return;
  if (i === null) { if (!e.shiftKey) sel.clear(); }
  else if (e.shiftKey) sel.has(i) ? sel.delete(i) : sel.add(i);
  else sel = new Set([i]);
  draw(false);
};
const selWhere = f => { sel = new Set(st.atoms.map((a, i) => i).filter(f)); draw(false); };
const selLabels = () => [...new Set([...sel].map(i => st.atoms[i].label))];
$('selLabel').onclick = () => { const L = new Set(selLabels()); selWhere(i => L.has(st.atoms[i].label)); };
$('selEl').onclick = () => { const E = new Set([...sel].map(i => st.atoms[i].el)); selWhere(i => E.has(st.atoms[i].el)); };
$('selFrag').onclick = () => {
  const keep = new Set(st.fragments().filter(f => f.atoms.some(i => sel.has(i))).flatMap(f => f.atoms));
  selWhere(i => keep.has(i));
};
$('selClear').onclick = () => { sel.clear(); draw(false); };
const delSel = () => {
  if (!sel.size) return;
  const n = sel.size;
  st.removeAtoms([...sel], 'delete', `deleted ${n} selected atoms (${labelList(selLabels(), 4)})`);
  toast(`Deleted ${n} atoms`); sel.clear(); draw(false);
};
$('selDelete').onclick = delSel;
$('selFull').onclick = () => { st.acceptAtoms([...sel], 'occupancy', `set ${labelList(selLabels(), 4)} to full occupancy`); draw(false); };
const undo = () => { if (!st?.history.length) return; const h = st.undo(); toast(`Undid: ${h.detail}`); sel.clear(); draw(false); };
$('undo').onclick = undo;
document.addEventListener('keydown', e => {
  if (e.target.matches('input, select, textarea')) return;
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); undo(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && mode === 'atoms') delSel();
  if (e.key === 'Escape') openPanel(null);
});
['showH', 'showCell', 'atomScale', 'bondRadius'].forEach(id => ($(id).oninput = () => {
  $('vShowH').checked = $('showH').checked; $('vShowCell').checked = $('showCell').checked; draw(false);
}));
$('vShowH').onchange = () => { $('showH').checked = $('vShowH').checked; draw(false); };
$('vShowCell').onchange = () => { $('showCell').checked = $('vShowCell').checked; draw(false); };
document.querySelectorAll('input[name=style]').forEach(r => (r.onchange = () => draw(false)));
['ra', 'rb', 'rc'].forEach(id => ($(id).onchange = () => draw(true)));
$('resetColors').onclick = () => { elementColors = {}; draw(false); };
const saveCif = () => st && download(st.toCIF(), (st.source || 'structure').replace(/\.cif$/i, '') + '_cleaned.cif', 'chemical/x-cif');
$('saveCif').onclick = saveCif; $('mSaveCif').onclick = saveCif;

// ------------------------------------------------------------ toolbar
document.querySelectorAll('[data-dir]').forEach(b => (b.onclick = () => v.viewAlong(b.dataset.dir.split(',').map(Number))));
document.querySelectorAll('[data-axis]').forEach(b => (b.onclick = () => v.viewTileAxis(b.dataset.axis)));
$('fit').onclick = () => (mode === 'atoms' ? draw(true) : v.build(true));
$('png').onclick = () => {
  const name = mode === 'atoms' ? (st?.source || 'structure').replace(/\.cif$/i, '') : v.data?.name || 'tiling';
  download(v.png(4), name + '.png');
};
$('background').oninput = () => { v.set({ background: $('background').value }); if (mode === 'atoms') draw(false); };
$('transparent').onchange = () => { v.set({ transparent: $('transparent').checked }); if (mode === 'atoms') draw(false); };
$('theme').onchange = () => {
  const t = $('theme').value;
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
};

// ------------------------------------------------------------ tiling
const sliders = ['radius', 'shrink', 'bulge', 'edgeWidth'];
function syncTiling() {
  for (const k of sliders) $(k).value = v.opts[k];
  $('edgeColor').value = v.opts.edgeColor;
  document.querySelector(`input[name=material][value=${v.opts.material}]`).checked = true;
  $('shells').value = v.opts.shells; $('cutFront').checked = v.opts.cutFront;
}
function showTilingChip() {
  if (!v.data) return;
  $('chip').hidden = false; $('chip').classList.remove('warn');
  $('chip').textContent = `${v.data.name} · ${v.data.signature}`;
}
function showScene(data) {
  if (mode !== 'tiles') {
    mode = 'tiles'; document.body.dataset.mode = 'tiles';
    document.querySelectorAll('.mode').forEach(b => b.classList.toggle('on', b.dataset.mode === 'tiles'));
    openPanel(null);
  }
  v.opts.shells = +$('shells').value; v.opts.cutFront = $('cutFront').checked;
  v.load(data);
  updateEmpty();
  $('types').innerHTML = ''; $('centerType').innerHTML = '';
  data.types.forEach((ty, i) => {
    const row = document.createElement('label'); row.className = 'type';
    row.innerHTML = `<input type="checkbox" checked><input type="color" value="${v.opts.colors[i]}">` +
      `<span><span class="mono">${ty.symbol}</span> <span class="hint">×${ty.count}</span></span>`;
    const [cb, col] = row.querySelectorAll('input');
    cb.onchange = () => v.set({ hidden: cb.checked ? v.opts.hidden.filter(x => x !== i) : [...v.opts.hidden, i] });
    col.oninput = () => { const c = [...v.opts.colors]; c[i] = col.value; v.set({ colors: c }); };
    $('types').appendChild(row);
    $('centerType').add(new Option(`${i + 1}: ${ty.symbol}`, i));
  });
  $('info').textContent = `${data.name}${data.group ? '  (' + data.group + ')' : ''}\nsignature: ${data.signature}\n\n${(data.log || []).join('\n')}`;
  showTilingChip(); syncTiling();
}
for (const k of sliders) $(k).oninput = () => v.set({ [k]: parseFloat($(k).value) });
$('edgeColor').oninput = () => v.set({ edgeColor: $('edgeColor').value });
document.querySelectorAll('input[name=material]').forEach(r => (r.onchange = () => v.set({ material: r.value })));
$('shells').onchange = () => { v.opts.shells = +$('shells').value; v.build(true); };
$('cutFront').onchange = () => { v.opts.cutFront = $('cutFront').checked; v.build(true); };
$('centerType').onchange = () => { v.opts.centerType = +$('centerType').value; v.build(true); };
$('file').onchange = async e => showScene(JSON.parse(await e.target.files[0].text()));
$('mOpenScene').onclick = () => $('file').click();
const loadExample = async () => showScene(await (await fetch('examples/nun.json')).json());
$('example').onclick = loadExample;
$('exampleLink').onclick = e => { e.preventDefault(); loadExample(); };
$('saveStyle').onclick = () => download(JSON.stringify(v.opts, null, 2), 'style.json', 'application/json');

// ------------------------------------------------------------ start (address options used by tests and the agent)
updateEmpty();
const qs = new URLSearchParams(location.search);
if (qs.get('scene')) fetch(qs.get('scene')).then(r => r.json()).then(showScene);
if (qs.get('cif')) fetch(qs.get('cif')).then(r => r.text()).then(async t => {
  await loadCifText(t, qs.get('cif').split('/').pop());
  if (qs.get('panel')) { openStep = null; openPanel(qs.get('panel')); }
});
window.mofTilerUI = {
  get structure() { return st; }, draw, openPanel, setMode, showScene,
  setSelection: s => { sel = new Set(s); draw(false); },
};
