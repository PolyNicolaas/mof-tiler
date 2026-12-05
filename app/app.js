// mof-tiler · the page: reads the controls, hands plain values to the viewer and the structure, draws the result.
import { Viewer } from './viewer.js';
import { readCIF, Structure } from './structure.js';
import { element } from './elements.js';
import { faceFamilies, defaultRates, wulffShape } from './morphology.js';
import { Growth, scaleBar } from './growth.js';
import { buildingUnits, terminations, buildSlab, slabGroup } from './surface.js';
import { LOOK, LOOK_DEFAULTS, setLook, onLook, restoreLook, PALETTES, PALETTE_NAMES, paletteColors, FACE_COLORS, NET_TYPE_COLORS, PORE_COLORS } from './look.js';
import { toSVG, toPDF, svgToPng, drawPrims } from './vector.js';
import { annotationPrims, symbolRuns, familyRuns, formatLength, LABEL_DEFAULTS } from './annotate.js';
import { Figure, mountComposer, TARGETS } from './figure.js';
import { isMetal } from './surface.js';
import { findPores, poreKinds } from './pores.js';
import { Vector3 as THREE_V, Quaternion as THREE_Q } from './vendor/three.module.js';
restoreLook();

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

// ------------------------------------------------------------ working indicator and the background worker
let busyDepth = 0, busyStart = 0, busyTimer = null;
function busy(msg) {
  if (!busyDepth++) {
    busyStart = performance.now();
    busyTimer = setInterval(() => { $('busyTime').textContent = `${((performance.now() - busyStart) / 1000).toFixed(0)} s`; }, 500);
    $('busyTime').textContent = '';
  }
  $('busyMsg').textContent = msg; $('busy').hidden = false; document.body.classList.add('is-busy');
}
const progress = msg => { $('busyMsg').textContent = msg; };
function done() {
  if (--busyDepth > 0) return;
  busyDepth = 0; clearInterval(busyTimer);
  $('busy').hidden = true; document.body.classList.remove('is-busy');
}
const nextFrame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
// show the badge, let it paint, then do the work
async function withBusy(msg, fn) {
  busy(msg); await nextFrame();
  try { return await fn(); } finally { done(); }
}
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const jobs = new Map(); let jobId = 0;
worker.onmessage = e => {
  const j = jobs.get(e.data.id); if (!j) return;
  if (e.data.progress) { progress(e.data.progress); return; }
  jobs.delete(e.data.id);
  e.data.error ? j.reject(new Error(e.data.error)) : j.resolve(e.data.result);
};
const inWorker = (task, payload) => new Promise((resolve, reject) => {
  const id = ++jobId; jobs.set(id, { resolve, reject }); worker.postMessage({ id, task, ...payload });
});
const labelList = (l, n = 8) => l.slice(0, n).join(', ') + (l.length > n ? ` … (+${l.length - n})` : '');

// ------------------------------------------------------------ rail, mode and panel
const TITLES = {
  open: ['Open', 'a CIF'], clean: ['Clean up', 'you decide every change'], size: ['Size', 'unit cells'],
  atoms: ['Atoms', 'how they are drawn'], colors: ['Colours', 'by element'], export: ['Export', ''],
  faces: ['Faces', 'growth rates'], pores: ['Pores', 'largest empty spheres'], cstyle: ['Style', 'crystal'], grow: ['Grow', 'a video'], look: ['Look', 'colours, sheen, light'], surface: ['Surface', 'chemistry of a face'],
  scene: ['Tiling', 'from the engine'], types: ['Tiles', 'kinds of tile'], cluster: ['Cluster', 'what is shown'],
  style: ['Style', 'tiles and outlines'], texport: ['Export', ''],
  nscene: ['Open', 'a scene made from a CIF'], ndraw: ['Net', 'how it is drawn'], ncompare: ['Compare', 'structure and reference'],
};
let mode = 'atoms', openStep = null;
function setMode(m) {
  mode = m; document.body.dataset.mode = m;
  document.querySelectorAll('.mode').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  openPanel(null);
  ['labL', 'labR', 'splitLine'].forEach(id => ($(id).hidden = true));
  if (m === 'atoms') { if (st) draw(true); else $('chip').hidden = true; }
  else if (m === 'net') { if (v.data?.nets) drawNets(true); }
  else if (m === 'crystal') { crystalSetup(); }
  else if (v.data) { atomsAvailability(); v.build(true); showTilingChip(); } else $('chip').hidden = true;
  updateEmpty();
}
function openPanel(step) {
  openStep = step && openStep !== step ? step : null;
  document.querySelectorAll('.step').forEach(b => b.classList.toggle('open', b.dataset.step === openStep));
  $('panel').hidden = !openStep;
  document.querySelectorAll('.page').forEach(p => (p.hidden = p.dataset.page !== openStep));
  if (openStep) { $('panelTitle').textContent = TITLES[openStep][0]; $('panelHint').textContent = TITLES[openStep][1]; }
  if (openStep === 'grow' && typeof fillGrowFamilies === 'function') fillGrowFamilies();
}
document.querySelectorAll('.mode').forEach(b => (b.onclick = () => setMode(b.dataset.mode)));
document.querySelectorAll('.step').forEach(b => (b.onclick = () => openPanel(b.dataset.step)));
$('panelClose').onclick = () => openPanel(null);
function updateEmpty() {
  const has = mode === 'atoms' ? !!st : mode === 'net' ? !!v.data?.nets : mode === 'crystal' ? !!cry : !!v.data;
  $('empty').hidden = has;
  $('empty').querySelector('b').textContent = mode === 'net' ? 'Open a scene made from a CIF (File ▸ Open tiling…)' : 'Start with a crystal structure';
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
  pores: $('poShow').checked && poreData && poreData.key === poreKey() ? { list: poreData.pores, kinds: poreData.kinds, colors: PORE_COLORS, opacity: +$('poOp').value } : null,
});
function draw(reset) {
  if (!st) return;
  v.showStructure(st, atomOpts(), sel, reset);
  refresh();
}
async function loadCifText(text, name) {
  busy(`Opening ${name}`);
  try {
    let data;
    try { data = await inWorker('readCIF', { text, name }); }
    catch (err) { if (/Worker|module/i.test(err.message)) data = readCIF(text, name, progress).toData(); else throw err; }
    st = Structure.fromData(data);
  } catch (err) { done(); toast('Could not read this CIF: ' + err.message, 6000); return; }
  sel = new Set(); elementColors = {};
  if (mode !== 'atoms') setMode('atoms');
  progress(`Drawing ${st.atoms.length.toLocaleString()} atoms`); await nextFrame();
  updateEmpty(); draw(true);
  done();
  // pores and a section belong to the structure: redo them for the new one
  if ($('poShow').checked) { await computePores(); showPoreKinds(); draw(false); }
  if (v.section) { sectionBase = null; applySection(); }
  if (st.unresolved) { openStep = null; openPanel('clean'); }
}
async function loadCifFile(f) {
  if (!f) return;
  await loadCifText(await f.text(), f.name);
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
    const b = document.createElement('button'); b.className = 'btn mini ' + cls; b.textContent = text;
    b.onclick = () => (text === 'Show' ? fn() : edit(`${text}…`, fn)); return b;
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
  if (mode === 'atoms') {
    $('chip').hidden = false; $('chip').classList.toggle('warn', !!n);
    $('chip').textContent = `${st.name} · ${st.atoms.length} atoms` + (n ? ` · ${n} to resolve` : '');
  }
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

// structure edits recompute bonds and checks: show the badge while they run
const edit = (msg, fn) => withBusy(st && st.atoms.length > 3000 ? `${msg} recomputing bonds for ${st.atoms.length.toLocaleString()} atoms` : msg, fn);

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
$('selFrag').onclick = () => withBusy('Finding the fragment', () => {
  const keep = new Set(st.fragments().filter(f => f.atoms.some(i => sel.has(i))).flatMap(f => f.atoms));
  selWhere(i => keep.has(i));
});
$('selClear').onclick = () => { sel.clear(); draw(false); };
const delSel = () => {
  if (!sel.size) return;
  const n = sel.size;
  st.removeAtoms([...sel], 'delete', `deleted ${n} selected atoms (${labelList(selLabels(), 4)})`);
  toast(`Deleted ${n} atoms`); sel.clear(); draw(false);
};
$('selDelete').onclick = () => edit('Deleting…', delSel);
$('selFull').onclick = () => edit('Updating…', () => { st.acceptAtoms([...sel], 'occupancy', `set ${labelList(selLabels(), 4)} to full occupancy`); draw(false); });
const undo = () => { if (!st?.history.length) return; edit('Undoing…', () => { const h = st.undo(); toast(`Undid: ${h.detail}`); sel.clear(); draw(false); }); };
$('undo').onclick = undo;
document.addEventListener('keydown', e => {
  if (e.target.matches('input, select, textarea')) return;
  if ((e.metaKey || e.ctrlKey) && e.key === 'z' && mode === 'atoms') { e.preventDefault(); undo(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && mode === 'atoms' && sel.size) edit('Deleting…', delSel);
  if (e.key === 'Escape') openPanel(null);
});
['showH', 'showCell', 'atomScale', 'bondRadius'].forEach(id => ($(id).oninput = () => {
  $('vShowH').checked = $('showH').checked; $('vShowCell').checked = $('showCell').checked; draw(false);
}));
$('vShowH').onchange = () => { $('showH').checked = $('vShowH').checked; draw(false); };
$('vShowCell').onchange = () => { $('showCell').checked = $('vShowCell').checked; draw(false); };
document.querySelectorAll('input[name=style]').forEach(r => (r.onchange = () => withBusy('Redrawing', () => draw(false))));
['ra', 'rb', 'rc'].forEach(id => ($(id).onchange = () => withBusy('Drawing the unit cells', () => draw(true))));
$('resetColors').onclick = () => { elementColors = {}; draw(false); };
const saveCif = () => st && download(st.toCIF(), (st.source || 'structure').replace(/\.cif$/i, '') + '_cleaned.cif', 'chemical/x-cif');
$('saveCif').onclick = saveCif; $('mSaveCif').onclick = saveCif;

// ------------------------------------------------------------ pores
let poreData = null;        // {key, pores, kinds}
function poreKey() { return st ? `${st.name}:${st.atoms.length}:${st.history.length}` : ''; }
async function computePores() {
  if (!st) return null;
  if (poreData?.key === poreKey()) return poreData;
  return withBusy('Finding the pores', async () => {
    await nextFrame();
    const r = findPores(st, {}, progress);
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
const apiPores = async (o = {}) => {
  if (o.show != null) $('poShow').checked = !!o.show;
  if (o.opacity != null) $('poOp').value = o.opacity;
  const d = $('poShow').checked || o.compute ? await computePores() : poreData;
  showPoreKinds(); draw(false); await idle();
  return d ? d.kinds.map(k => ({ diameter: +k.d.toFixed(2), perCell: k.count })) : [];
};

// ------------------------------------------------------------ toolbar
document.querySelectorAll('[data-dir]').forEach(b => (b.onclick = () => v.viewAlong(b.dataset.dir.split(',').map(Number))));
document.querySelectorAll('[data-axis]').forEach(b => (b.onclick = () => v.viewTileAxis(b.dataset.axis)));
$('fit').onclick = () => (mode === 'atoms' ? draw(true) : mode === 'net' ? drawNets(true) : mode === 'crystal' ? drawCrystal(true) : v.build(true));

// ------------------------------------------------------------ image size
const PRESETS = {
  screen: () => ({ unit: 'px', w: $('view').clientWidth * 2, h: $('view').clientHeight * 2, dpi: 144, lock: true }),
  slide: () => ({ unit: 'px', w: 1920, h: 1080, dpi: 144, lock: false }),
  slide4k: () => ({ unit: 'px', w: 3840, h: 2160, dpi: 288, lock: false }),
  col1: () => ({ unit: 'cm', w: 8.5, h: null, dpi: 600, lock: true }),
  col2: () => ({ unit: 'cm', w: 17.8, h: null, dpi: 600, lock: true }),
  toc: () => ({ unit: 'cm', w: 8.25, h: 4.45, dpi: 600, lock: false }),
  poster: () => ({ unit: 'cm', w: 30, h: null, dpi: 300, lock: true }),
  square: () => ({ unit: 'px', w: 2048, h: 2048, dpi: 300, lock: false }),
};
const PER_INCH = { px: null, cm: 2.54, in: 1 };
const unit = () => document.querySelector('input[name=imgUnit]:checked').value;
const viewAspect = () => ($('view').clientWidth || 4) / ($('view').clientHeight || 3);
const toPx = (x, u = unit()) => (u === 'px' ? x : (x / PER_INCH[u]) * +$('imgDpi').value);
const fromPx = (p, u = unit()) => (u === 'px' ? p : (p / +$('imgDpi').value) * PER_INCH[u]);
const roundU = (x, u = unit()) => (u === 'px' ? Math.round(x) : Math.round(x * 100) / 100);
function imgPixels() {
  const w = Math.max(1, Math.round(toPx(+$('imgW').value || 0)));
  const h = Math.max(1, Math.round(toPx(+$('imgH').value || 0)));
  return [w, h];
}
function imgInfo() {
  const [w, h] = imgPixels(), dpi = +$('imgDpi').value;
  const cm = x => ((x / dpi) * 2.54).toFixed(1);
  $('imgInfo').textContent = `${w} × ${h} px · ${cm(w)} × ${cm(h)} cm at ${dpi} dpi`;
  try { localStorage.setItem('mofTiler.image', JSON.stringify({ preset: $('imgPreset').value, unit: unit(), w: $('imgW').value, h: $('imgH').value, dpi: $('imgDpi').value, lock: $('imgLock').checked, transparent: $('imgTransparent').checked })); } catch {}
}
let labelsReady = false;   // the label settings are read (see below)
const PRESET_PT = { screen: 12, slide: 18, slide4k: 18, col1: 7, col2: 7, toc: 8, poster: 24, square: 12 };
function applyPreset(key) {
  if (key === 'custom') return imgInfo();
  const p = PRESETS[key]();
  if (PRESET_PT[key]) { $('lbPt').value = PRESET_PT[key]; if (labelsReady) saveLabels(); }
  document.querySelector(`input[name=imgUnit][value=${p.unit}]`).checked = true;
  $('imgDpi').value = p.dpi; $('imgLock').checked = p.lock;
  $('imgW').value = roundU(p.w, p.unit);
  $('imgH').value = roundU(p.h ?? p.w / viewAspect(), p.unit);
  imgInfo();
}
$('imgPreset').onchange = () => applyPreset($('imgPreset').value);
const custom = () => { $('imgPreset').value = 'custom'; };
$('imgW').oninput = () => { custom(); if ($('imgLock').checked) $('imgH').value = roundU(+$('imgW').value / viewAspect()); imgInfo(); };
$('imgH').oninput = () => { custom(); if ($('imgLock').checked) $('imgW').value = roundU(+$('imgH').value * viewAspect()); imgInfo(); };
$('imgDpi').oninput = () => { custom(); imgInfo(); };
$('imgLock').onchange = () => { if ($('imgLock').checked) $('imgH').value = roundU(+$('imgW').value / viewAspect()); imgInfo(); };
$('imgTransparent').onchange = imgInfo;
let lastUnit = 'px';
document.querySelectorAll('input[name=imgUnit]').forEach(r => (r.onchange = () => {
  // same size, new units
  const w = toPx(+$('imgW').value, lastUnit), h = toPx(+$('imgH').value, lastUnit);
  lastUnit = unit(); $('imgW').value = roundU(fromPx(w)); $('imgH').value = roundU(fromPx(h)); imgInfo();
}));
$('imageMenu').addEventListener('toggle', () => { if ($('imageMenu').open && $('imgLock').checked) { $('imgH').value = roundU(+$('imgW').value / viewAspect()); imgInfo(); } });
try {
  const saved = JSON.parse(localStorage.getItem('mofTiler.image') || 'null');
  if (saved) {
    $('imgPreset').value = saved.preset; document.querySelector(`input[name=imgUnit][value=${saved.unit}]`).checked = true;
    lastUnit = saved.unit; $('imgW').value = saved.w; $('imgH').value = saved.h; $('imgDpi').value = saved.dpi;
    $('imgLock').checked = saved.lock; $('imgTransparent').checked = saved.transparent;
    imgInfo();
  } else applyPreset('screen');
} catch { applyPreset('screen'); }

// PNG files carry their resolution in a pHYs chunk, so documents place them at the right physical size
function withDpi(dataUrl, dpi) {
  const bin = atob(dataUrl.split(',')[1]);
  const png = Uint8Array.from(bin, c => c.charCodeAt(0));
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4);   // length, "pHYs"
  dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;      // pixels per metre, x and y; unit = metre
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const at = 33;                                                 // after the signature and the IHDR chunk
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, at)); out.set(chunk, at); out.set(png.subarray(at), at + chunk.length);
  return new Blob([out], { type: 'image/png' });
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

$('png').onclick = () => exportView(imgFormat());
$('background').oninput = () => setLook({ background: $('background').value, transparent: false });
$('theme').onchange = () => {
  const t = $('theme').value;
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
};

// ------------------------------------------------------------ tiling
const sliders = ['radius', 'shrink', 'bulge', 'edgeWidth', 'tileOpacity'];

// atoms can be drawn with the tiles when both are in the same crystal frame (same cell)
function framesMatch() {
  if (!st || !v.data || v.data.frame !== 'crystal') return false;
  const lens = v.data.cell.map(c => Math.hypot(...c)).sort((a, b) => a - b);
  const mine = st.cellParams.slice(0, 3).slice().sort((a, b) => a - b);
  return lens.every((l, i) => Math.abs(l - mine[i]) / mine[i] < 0.01);
}
function atomsAvailability() {
  const ok = framesMatch();
  $('showAtoms').disabled = !ok;
  if (!ok) { $('showAtoms').checked = false; v.opts.showAtoms = false; }
  $('atomsHint').textContent = ok ? `Atoms from ${st.source}; hydrogens follow the Atoms settings.`
    : !v.data ? '' : v.data.frame !== 'crystal' ? 'This tiling is in the ideal (symmetric) frame, not the crystal\'s, so atoms cannot be overlaid.'
    : 'Open the CIF this tiling was made from (Atoms mode) to show its atoms here.';
}
$('showAtoms').onchange = () => withBusy('Placing the atoms', () => {
  v.structure = st; v.atomOpts = { ...(v.atomOpts || {}), ...atomOpts() };
  v.set({ showAtoms: $('showAtoms').checked });
});
function syncTiling() {
  for (const k of sliders) $(k).value = v.opts[k];
  $('showAtoms').checked = v.opts.showAtoms;
  $('shells').value = v.opts.shells; $('cutFront').checked = v.opts.cutFront;
}
function showTilingChip() {
  if (!v.data) return;
  $('chip').hidden = false; $('chip').classList.remove('warn');
  $('chip').textContent = `${v.data.name} · ${v.data.signature}`;
}
function showScene(data, stay = false) {
  if (!stay && mode !== 'tiles') {
    mode = 'tiles'; document.body.dataset.mode = 'tiles';
    document.querySelectorAll('.mode').forEach(b => b.classList.toggle('on', b.dataset.mode === 'tiles'));
    openPanel(null);
  }
  v.opts.shells = +$('shells').value; v.opts.cutFront = $('cutFront').checked;
  tsel = new Set(); hideHistory.length = 0;
  v.selectedTiles = tsel;
  $('clearShape').hidden = true;
  if (v.section) sectionBase = null;           // a section is re-placed on the new content
  v.load(data, { hiddenTiles: data.hiddenTiles || [] });
  if (v.section) applySection();
  tileRefresh();
  updateEmpty();
  $('types').innerHTML = ''; $('centerType').innerHTML = '';
  data.types.forEach((ty, i) => {
    const row = document.createElement('label'); row.className = 'type';
    row.innerHTML = `<input type="checkbox" checked><input type="color" value="${v.opts.colors[i]}">` +
      `<span><span class="mono">${ty.symbol}</span> <span class="hint">×${ty.count}</span></span>` +
      `<input type="number" class="tshell" min="0" max="12" placeholder="all" title="With shells: draw this type only up to this shell (blank: all)">`;
    const [cb, col, ts] = row.querySelectorAll('input');
    ts.value = i in (v.opts.typeShells || {}) ? v.opts.typeShells[i] : '';
    ts.onchange = () => withBusy('Building the cluster', () => {
      const t = { ...(v.opts.typeShells || {}) };
      if (ts.value === '') delete t[i]; else t[i] = +ts.value;
      v.set({ typeShells: t });
    });
    cb.onchange = () => v.set({ hidden: cb.checked ? v.opts.hidden.filter(x => x !== i) : [...v.opts.hidden, i] });
    col.oninput = () => { const c = [...v.opts.colors]; c[i] = col.value; v.set({ colors: c }); };
    $('types').appendChild(row);
    $('centerType').add(new Option(`${i + 1}: ${ty.symbol}`, i));
  });
  $('info').textContent = `${data.name}${data.group ? '  (' + data.group + ')' : ''}\nsignature: ${data.signature}\n\n${(data.log || []).join('\n')}`;
  if (mode === 'tiles') showTilingChip(); syncTiling(); atomsAvailability();
  netSetup();
  if (mode === 'net') { updateEmpty(); if (data.nets) drawNets(true); }
}
for (const k of sliders) $(k).oninput = () => v.set({ [k]: parseFloat($(k).value) });
$('shells').onchange = () => withBusy('Building the cluster', () => { v.opts.shells = +$('shells').value; v.build(true); });
$('cutFront').onchange = () => withBusy('Building the cluster', () => { v.opts.cutFront = $('cutFront').checked; v.build(true); });
$('centerType').onchange = () => withBusy('Building the cluster', () => { v.opts.centerType = +$('centerType').value; v.build(true); });
$('file').onchange = e => withBusy('Loading the tiling', async () => showScene(JSON.parse(await e.target.files[0].text())));
$('mOpenScene').onclick = () => $('file').click();
const loadExample = () => withBusy('Loading the NU-1301 tiling', async () => showScene(await (await fetch('examples/nun.json')).json()));
$('example').onclick = loadExample;
$('exampleLink').onclick = e => { e.preventDefault(); loadExample(); };
const cameraState = () => ({ position: v.camera.position.toArray(), target: v.controls.target.toArray(), fov: v.camera.fov });
$('saveStyle').onclick = () => download(JSON.stringify({ ...v.opts, look: { ...LOOK }, scene: v.data?.name, camera: cameraState() }, null, 2), (v.data?.name || 'tiling') + '-style.json', 'application/json');
$('loadStyle').onchange = async e => {
  const o = JSON.parse(await e.target.files[0].text()); delete o.scene;
  if (o.look) { setLook(o.look); syncLookUI(); delete o.look; }
  const cam = o.camera; delete o.camera;
  hideHistory.push([...v.opts.hiddenTiles]);
  withBusy('Applying the style', () => {
    Object.assign(v.opts, o); v.build(true);
    if (cam) { v.camera.position.fromArray(cam.position); v.controls.target.fromArray(cam.target); v.camera.fov = cam.fov; v.camera.updateProjectionMatrix(); v.controls.update(); v.render(); }
    syncTiling(); tileRefresh();
    // refresh tile-type colour swatches
    document.querySelectorAll('#types .type input[type=color]').forEach((c, i) => (c.value = v.opts.colors[i]));
  });
};

// ------------------------------------------------------------ net view: the structure's net next to the reference
let nHighlight = null, nTypeColors = {};
const netOpts = () => ({
  repeat: [+$('nra').value || 1, +$('nrb').value || 1, +$('nrc').value || 1],
  vertexRadius: +$('nvr').value, edgeRadius: +$('ner').value, edgeColor: $('nec').value,
  showCell: $('nshowCell').checked, showAtoms: $('nshowAtoms').checked, atomOpacity: +$('natomOp').value,
  typeColors: nTypeColors, highlight: nHighlight, edges: document.querySelector('input[name=nedges]:checked').value,
});
function netFramesMatch() {
  const n = v.data?.nets; if (!st || !n) return false;
  const lens = n.crystal.cell.map(c => Math.hypot(...c)).sort((a, b) => a - b);
  const mine = st.cellParams.slice(0, 3).sort((a, b) => a - b);
  return lens.every((l, i) => Math.abs(l - mine[i]) / mine[i] < 0.01);
}
function netSetup() {
  const n = v.data?.nets;
  nHighlight = null; nTypeColors = {};
  if (!n) { $('ninfo').innerHTML = '<span class="hint">This scene has no net (made from a net name, not a CIF).</span>'; return; }
  const ok = netFramesMatch(); $('nshowAtoms').disabled = !ok; if (!ok) $('nshowAtoms').checked = false;
  const deg = x => [...new Set(x.degree)].sort((a, b) => a - b).join(', ');
  const refName = (n.ideal.name || '').replace(/^.*:\s*/, '');
  $('ninfo').innerHTML = `<div class="netinfo">
    <b>Structure</b><span>${n.crystal.frac.length} vertices, ${n.crystal.edges.length} edges per cell · ${deg(n.crystal)}-connected</span>
    <b>Reference</b><span><span class="mono">${refName}</span> · ${n.ideal.frac.length} vertices, ${n.ideal.edges.length} edges per cell</span>
    <b>Same graph</b><span>${n.same_graph ? 'yes: vertex for vertex, the two drawings are the same net' :
      '<span style="color:var(--warn)">no</span>: the building units of this structure collapse to a different graph than the reported net, so the drawings differ'}</span></div>`;
  const types = [...new Set(n.crystal.types)];
  $('ntypes').innerHTML = '';
  types.forEach((t, i) => {
    const row = document.createElement('label'); row.className = 'type';
    row.innerHTML = `<span></span><input type="color" value="${NET_TYPE_COLORS[i % NET_TYPE_COLORS.length]}"><span class="mono">${t || 'vertex'} <span class="hint">×${n.crystal.types.filter(x => x === t).length}</span></span>`;
    row.querySelector('input').oninput = e => { nTypeColors[t] = e.target.value; drawNets(false); };
    $('ntypes').appendChild(row);
  });
}
function drawNets(reset) {
  const n = v.data?.nets; if (!n) return;
  v.structure = st; v.atomOpts = st ? atomOpts() : v.atomOpts;
  v.showNets(n, netOpts(), reset);
  const refName = (n.ideal.name || '').replace(/^.*:\s*/, '');
  $('labL').innerHTML = n.same_graph ? 'From the structure' : 'From the structure <b>(a different graph)</b>';
  $('labR').innerHTML = `Reference · <b>${refName}</b>${n.same_graph ? '' : ' (reported net)'}`;
  ['labL', 'labR', 'splitLine'].forEach(id => ($(id).hidden = false));
}
v.onPickVertex = (i, side) => {
  const n = v.data?.nets; if (!n) return;
  nHighlight = i;
  if (i === null) { $('nsel').textContent = 'Click a vertex in either drawing.'; drawNets(false); return; }
  const net = side === 'ideal' ? n.ideal : n.crystal;
  const f = x => x.map(c => c.toFixed(3)).join(', ');
  $('nsel').innerHTML = `<div class="netinfo"><b>Vertex</b><span>${i + 1} (${side === 'ideal' ? 'reference' : 'structure'})</span>
    <b>Type</b><span class="mono">${net.types[i] || '—'}</span><b>Connected to</b><span>${net.degree[i]}</span>
    <b>Position</b><span class="mono">${f(net.frac[i])}</span>` +
    (n.same_graph ? `<b>Same vertex</b><span>highlighted in both drawings; reference at <span class="mono">${f(n.ideal.frac[i])}</span></span>` : '') + '</div>';
  if (!n.same_graph && side === 'ideal') nHighlight = null;
  drawNets(false);
  if (openStep !== 'ncompare') { openStep = null; openPanel('ncompare'); }
};
['nra', 'nrb', 'nrc'].forEach(id => ($(id).onchange = () => withBusy('Drawing the nets', () => drawNets(true))));
['nvr', 'ner', 'nec', 'natomOp'].forEach(id => ($(id).oninput = () => drawNets(false)));
['nshowCell'].forEach(id => ($(id).onchange = () => drawNets(false)));
document.querySelectorAll('input[name=nedges]').forEach(r => (r.onchange = () => drawNets(false)));
$('nshowAtoms').onchange = () => withBusy('Placing the atoms', () => drawNets(false));
$('nfile').onchange = e => withBusy('Loading the scene', async () => showScene(JSON.parse(await e.target.files[0].text()), true));
document.querySelectorAll('[data-ndir]').forEach(b => (b.onclick = () => v.viewAlong(b.dataset.ndir.split(',').map(Number))));

// ------------------------------------------------------------ tile tools: select and hide single cages
let tsel = new Set();
const hideHistory = [];
function tileRefresh() {
  v.selectedTiles = tsel;
  const any = tsel.size > 0, nh = v.opts.hiddenTiles.length;
  ['tSelType', 'tSelClear', 'tIsolate', 'tHide'].forEach(id => ($(id).disabled = !any));
  $('tShowAll').disabled = !nh; $('tShowAll').textContent = nh ? `Show all (${nh} hidden)` : 'Show all';
  $('tUndo').disabled = !hideHistory.length;
  if (any) {
    const kinds = [...new Set([...tsel].map(k => v.data.types[v.data.tiles[+k.split('@')[0]].type].symbol))];
    $('tselinfo').textContent = `${tsel.size} selected: ${kinds.join(', ')}`;
  } else $('tselinfo').textContent = 'Click a tile to select it; shift-click to add.';
}
function setHidden(list, what) {
  hideHistory.push([...v.opts.hiddenTiles]);
  tsel = new Set();
  withBusy(what, () => { v.selectedTiles = tsel; v.set({ hiddenTiles: list }); tileRefresh(); });
}
v.onPickTile = (key, e) => {
  if (mode !== 'tiles') return;
  if (key === null) { if (!e.shiftKey) tsel.clear(); }
  else if (e.shiftKey) tsel.has(key) ? tsel.delete(key) : tsel.add(key);
  else tsel = new Set([key]);
  v.selectedTiles = tsel; v.build(false); tileRefresh();
};
$('tSelType').onclick = () => {
  const kinds = new Set([...tsel].map(k => v.data.tiles[+k.split('@')[0]].type));
  tsel = new Set(v.shownTiles.filter(t => kinds.has(t.tile.type)).map(t => t.key));
  v.selectedTiles = tsel; v.build(false); tileRefresh();
};
$('tSelClear').onclick = () => { tsel.clear(); v.build(false); tileRefresh(); };
const hideSel = () => tsel.size && setHidden([...new Set([...v.opts.hiddenTiles, ...tsel])], `Hiding ${tsel.size} tile${tsel.size > 1 ? 's' : ''}`);
$('tHide').onclick = hideSel;
$('tIsolate').onclick = () => setHidden([...new Set([...v.opts.hiddenTiles, ...v.shownTiles.map(t => t.key).filter(k => !tsel.has(k))])], 'Hiding the other tiles');
$('tShowAll').onclick = () => setHidden([], 'Showing every tile');
const tileUndo = () => {
  if (!hideHistory.length) return;
  const prev = hideHistory.pop();
  withBusy('Undoing', () => { v.set({ hiddenTiles: prev }); tileRefresh(); });
};
$('tUndo').onclick = tileUndo;
document.addEventListener('keydown', e => {
  if (mode !== 'tiles' || e.target.matches('input, select, textarea')) return;
  if (e.key === 'Delete' || e.key === 'Backspace') hideSel();
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); tileUndo(); }
});

// ------------------------------------------------------------ crystal shape
// Growth-face families and the Wulff shape for per-family growth rates.
let cry = null;           // { key, cell, families, base, mult, colors, shape }
function crystalSource() {
  // the framework net of a tiling scene if there is one, else the open structure
  const net = v.data?.nets?.crystal;
  if (net) return {
    key: 'net:' + (v.data.name || ''), name: v.data.name, what: `the net of ${v.data.name} (${net.frac.length} vertices per cell)`,
    cell: net.cell, points: net.frac, types: net.types || null,
    segments: net.edges.map(([i, j, o]) => [net.frac[i], net.frac[j].map((x, k) => x + o[k])]),
  };
  if (st) {
    const heavy = st.atoms.map((a, i) => i).filter(i => st.atoms[i].el !== 'H');
    const cell = [0, 1, 2].map(k => st.cell.map(r => r[k]));
    return {
      key: 'st:' + st.name + ':' + st.atoms.length, name: st.name, what: `the atoms and bonds of ${st.name}`,
      cell, points: heavy.map(i => st.atoms[i].frac), types: heavy.map(i => st.atoms[i].el),
      segments: [...st.bonds.map(b => [st.atoms[b.i].frac, st.atoms[b.j].frac.map((x, k) => x + b.shift[k]), 1]), ...weakContacts(st)],
    };
  }
  return null;
}
// Close non-bonded contacts between heavy atoms of different molecules or layers (3.0-4.2 A),
// e.g. the pi-stacking that holds 2D COF layers together: weak links, weight 0.1 each.
function weakContacts(st) {
  // pairs joined by three or fewer bonds are molecular geometry, not contacts
  const n = st.atoms.length, adj = Array.from({ length: n }, () => []);
  for (const b of st.bonds) { adj[b.i].push([b.j, b.shift]); adj[b.j].push([b.i, b.shift.map(x => -x)]); }
  const near = i => {
    const seen = new Set([`${i},0,0,0`]); let front = [[i, [0, 0, 0]]];
    for (let d = 0; d < 3; d++) {
      const next = [];
      for (const [u, o] of front) for (const [v, sh] of adj[u]) {
        const t = [o[0] + sh[0], o[1] + sh[1], o[2] + sh[2]], k = `${v},${t[0]},${t[1]},${t[2]}`;
        if (!seen.has(k)) { seen.add(k); next.push([v, t]); }
      }
      front = next;
    }
    return seen;
  };
  const cache = new Map();
  const out = [];
  st.forPairs(4.2, (i, j, d, shift) => {
    if (d < 3.0 || st.atoms[i].el === 'H' || st.atoms[j].el === 'H') return;
    if (!cache.has(i)) cache.set(i, near(i));
    if (cache.get(i).has(`${j},${shift[0]},${shift[1]},${shift[2]}`)) return;
    out.push([st.atoms[i].frac, st.atoms[j].frac.map((x, k) => x + shift[k]), 0.1]);
  });
  return out;
}
function crystalSetup(force = false) {
  const src = crystalSource();
  if (!src) { cry = null; updateEmpty(); $('crySource').textContent = 'Open a CIF (Atoms) or a tiling scene (Tiles) first.'; return; }
  const maxIndex = +$('cryMax').value;
  const key = src.key + ':' + maxIndex;
  if (cry && cry.key === key && !force) { drawCrystal(true); return; }
  withBusy('Finding growth faces', async () => {
    await nextFrame();
    const { ops, families } = faceFamilies(src.cell, { points: src.points, types: src.types, segments: src.segments, maxIndex });
    cry = { key, name: src.name, cell: src.cell, families, ops, mult: families.map(() => 1), colors: families.map((_, i) => FACE_COLORS[i % FACE_COLORS.length]) };
    setCrystalModel();
    $('crySource').textContent = `From ${src.what}. ${ops.length} symmetry operations, ${families.length} face families up to index ${maxIndex}.`;
    updateEmpty();
    drawCrystal(true);
  });
}
function setCrystalModel() {
  const model = document.querySelector('input[name=cryModel]:checked').value;
  cry.base = defaultRates(cry.families, model);
  // list order: slowest (most important) first
  cry.order = cry.families.map((_, i) => i).sort((a, b) => cry.base[a] - cry.base[b]);
}
function crystalShape() {
  const dists = cry.families.map((_, i) => cry.base[i] * cry.mult[i]);
  return wulffShape(cry.families, cry.cell, dists);
}
let viewKind = 'shape';     // in Crystal mode: the shape, or the surface slab of a face
function drawCrystal(resetCamera = false) {
  if (!cry) return;
  viewKind = 'shape';
  cry.shape = crystalShape();
  const one = $('cryOneColor').checked;
  const colors = cry.families.map((_, i) => (one ? $('cryColor').value : cry.colors[i]));
  v.showCrystal(cry.shape, colors, { edgeWidth: +$('cryEdge').value, view: cry.view }, resetCamera);
  renderFamilies();
  $('chip').hidden = false;
  const tot = cry.shape.areaByFamily.reduce((a, b) => a + b, 0);
  const main = cry.order.filter(i => cry.shape.areaByFamily[i] / tot > 0.01).slice(0, 4)
    .map(i => `${cry.families[i].label} ${(100 * cry.shape.areaByFamily[i] / tot).toFixed(0)}%`);
  $('chip').textContent = `${cry.name} · ${main.join(' · ')}`;
}
function renderFamilies() {
  const box = $('families');
  const tot = cry.shape.areaByFamily.reduce((a, b) => a + b, 0);
  const list = $('cryAll').checked ? cry.order : cry.order.slice(0, 12);
  if (box.dataset.key !== cry.key + list.length) {
    box.innerHTML = ''; box.dataset.key = cry.key + list.length;
    for (const i of list) {
      const f = cry.families[i];
      const row = document.createElement('div'); row.className = 'fam'; row.dataset.i = i;
      row.innerHTML = `<input type="color" value="${cry.colors[i]}"><span class="lab" title="${f.members.length} faces; effective spacing d = ${f.d.toFixed(2)} Å${f.n > 1 ? ` (reflection ${f.hkl.map(x => f.n * x).join(' ')}: the space group thins the planes ${f.n}-fold)` : ''}">${f.label} <span class="hint">×${f.members.length}</span></span>` +
        `<input type="range" min="-1" max="1" step="0.02" value="${Math.log10(cry.mult[i])}" title="Relative growth rate"><span class="pct"></span>` +
        `<button class="btn mini sfbtn" title="Show the atoms at this face">⊥</button>`;
      const [col, rate] = row.querySelectorAll('input');
      row.querySelector('.sfbtn').onclick = () => openSurface(i);
      col.oninput = () => { cry.colors[i] = col.value; drawCrystal(); };
      rate.oninput = () => { cry.mult[i] = Math.pow(10, +rate.value); drawCrystal(); };
      rate.ondblclick = () => { cry.mult[i] = 1; rate.value = 0; drawCrystal(); };
      box.appendChild(row);
    }
  }
  for (const row of box.children) {
    const i = +row.dataset.i, a = cry.shape.areaByFamily[i] / tot;
    row.querySelector('.pct').textContent = a > 0.0005 ? (100 * a).toFixed(a < 0.1 ? 1 : 0) + '%' : '–';
    row.classList.toggle('absent', !(a > 0.0005));
  }
}
document.querySelectorAll('input[name=cryModel]').forEach(r => (r.onchange = () => { if (cry) { setCrystalModel(); $('families').dataset.key = ''; drawCrystal(); } }));
$('cryMax').onchange = () => crystalSetup(true);
$('cryReset').onclick = () => { if (!cry) return; cry.mult = cry.families.map(() => 1); $('families').dataset.key = ''; drawCrystal(); };
$('cryAll').onchange = () => { if (cry) { $('families').dataset.key = ''; renderFamilies(); } };
['cryEdge', 'cryColor'].forEach(id => ($(id).oninput = () => drawCrystal()));
$('cryOneColor').onchange = () => drawCrystal();
document.querySelectorAll('[data-cdir]').forEach(b => (b.onclick = () => {
  if (!cry) return;
  const d = b.dataset.cdir.split(',').map(Number);
  cry.view = [0, 1, 2].map(k => d[0] * cry.cell[0][k] + d[1] * cry.cell[1][k] + d[2] * cry.cell[2][k]);
  v.explicitView = true;
  drawCrystal(true);
}));
// for headless rendering and the agent
window.mofTilerCrystal = {
  setup: () => crystalSetup(true),
  get: () => cry && { families: cry.families.map((f, i) => ({ label: f.label, hkl: f.hkl, n: f.n, d: f.d, cuts: f.cuts, base: cry.base[i], mult: cry.mult[i] })), areas: cry.shape?.areaByFamily },
  setRate: (label, mult) => { const i = cry.families.findIndex(f => f.label === label || f.hkl.join('') === label); if (i >= 0) { cry.mult[i] = mult; $('families').dataset.key = ''; drawCrystal(); } return i; },
  draw: reset => drawCrystal(reset),
};

// ------------------------------------------------------------ a crystal made of its cages
// The tiling's tiles whose centres lie inside the predicted Wulff shape, scaled to a given
// number of cages across, optionally cut open at the front.
async function cagesCrystal(across = 6, cut = false) {
  if (!cry?.shape) throw new Error('predict the crystal shape first (Crystal mode)');
  if (!v.data || v.data.frame !== 'crystal' || !cry.key.startsWith('net:')) throw new Error('needs a tiling made from this structure (crystal frame), open in Tiles');
  const dists = cry.families.map((_, i) => cry.base[i] * cry.mult[i]);
  const seen = new Set(), planes = [];
  for (const f of cry.shape.faces) {
    const n = f.normal.clone().normalize(), k = n.toArray().map(x => x.toFixed(4)).join(',');
    if (seen.has(k)) continue; seen.add(k);
    planes.push({ n: n.toArray(), d: dists[f.family] });
  }
  const A = v.data.cell.map(r => new THREE_V(...r));
  const spacing = Math.cbrt(Math.abs(A[0].dot(A[1].clone().cross(A[2]))) / v.data.tiles.length);
  const dmin = Math.min(...planes.map(p => p.d));
  const s = (across / 2) * spacing / dmin;
  planes.forEach(p => (p.d *= s));
  const reach = Math.max(...cry.shape.vertices.map(x => x.length())) * s;
  let maxSize = 0;
  for (const t of v.data.tiles) { const c = new THREE_V(...t.center); for (const f of t.faces) for (const p of f) maxSize = Math.max(maxSize, c.distanceTo(new THREE_V(...p))); }
  setMode('tiles');
  await idle();
  return withBusy(`Placing the cages of a ${across}-cage crystal`, async () => {
    Object.assign(v.opts, { clipShape: planes, shells: 0, radius: reach / (2 * maxSize) + 0.6, cutFront: cut });
    $('shells').value = 0; $('cutFront').checked = cut; $('clearShape').hidden = false;
    if (cry.view) v.viewDir = new THREE_V(...cry.view).normalize();
    v.build(true); syncTiling();
    return v.shownTiles.length;
  });
}
$('cgBuild').onclick = () => cagesCrystal(+$('cgAcross').value, $('cgCut').checked).then(n => n && toast(`${n} cages`)).catch(err => toast(err.message, 6000));
$('clearShape').onclick = () => withBusy('Building the cluster', () => { v.opts.clipShape = null; v.opts.shells = 2; $('shells').value = 2; $('clearShape').hidden = true; v.build(true); syncTiling(); });
const apiCages = async (o = {}) => { const n = await cagesCrystal(o.across ?? 6, !!o.cut); await idle(); return { tiles: n }; };

// ------------------------------------------------------------ surface chemistry of a face
let surf = null;            // { fam, h, terms, termIndex, bu, stKey, view }
const setStep = step => { if (openStep !== step) openPanel(step); };
function openSurface(fam) {
  if (!st) { toast('The surface view needs the atoms: open the CIF in Atoms first.', 6000); return; }
  setStep('surface');
  fillSurfaceFamilies(fam);
  surfaceFace(fam);
}
function fillSurfaceFamilies(fam) {
  const sel = $('sfFam'); sel.innerHTML = '';
  for (const i of cry.order.slice(0, 12)) sel.add(new Option(cry.families[i].label, i));
  if (fam != null) sel.value = fam;
}
function surfaceFace(fam) {
  withBusy('Cutting the surface', async () => {
    await nextFrame();
    const key = st.name + ':' + st.atoms.length + ':' + st.bonds.length;
    if (!surf || surf.stKey !== key) surf = { stKey: key, bu: buildingUnits(st), view: 'tilt' };
    const f = cry.families[fam];
    // the structure's own cell (the atoms' frame); Miller indices are the same lattice
    surf.fam = fam; surf.h = f.hkl;
    surf.terms = terminations(st, surf.h, surf.bu);
    surf.termIndex = 0;
    $('sfFace').textContent = f.label;
    const ts = $('sfTerm'); ts.innerHTML = '';
    surf.terms.forEach((t, k) => ts.add(new Option(`${t.label} · ${(t.metalPerNm2 + t.ligandPerNm2).toFixed(1)} bonds/nm²`, k)));
    drawSurface(true);
  });
}
function drawSurface(resetCamera = false) {
  if (!surf || !surf.terms?.length) return;
  const t = surf.terms[surf.termIndex];
  viewKind = 'surface';
  const depth = +$('sfDepth').value, width = +$('sfWidth').value;
  const slab = buildSlab(st, surf.h, t.z, { depth, width, showH: $('sfH').checked, bu: surf.bu });
  surf.slab = slab;
  const g = slabGroup(slab, { colors: elementColors, plane: $('sfPlane').checked, highlight: $('sfHalo').checked, cutColor: $('sfCut').value });
  g.position.y = depth / 2;               // centre the slab on the view target
  const dirs = { top: [0, 1, 0.0001], side: [0, 0.02, 1], tilt: [0.35, 0.75, 1] };
  v.showGroup(g, { dir: dirs[surf.view], radius: Math.hypot(width / 2, depth / 2) * 0.95, resetCamera });
  // chemistry summary
  const rows = slab.cuts.map(c => `<tr><td>${c.pair}</td><td style="text-align:right">${c.perNm2.toFixed(2)}</td></tr>`).join('');
  const ex = [...slab.exposed].map(([e, n]) => `${e} ${n}`).join(', ');
  $('sfChem').innerHTML = `<b>${t.label}</b><br>Broken bonds per nm² of surface:` +
    `<table style="width:100%;margin:4px 0">${rows}<tr><td><b>total</b></td><td style="text-align:right"><b>${slab.totalPerNm2.toFixed(2)}</b></td></tr></table>` +
    `Exposed atoms in this slab (haloed): ${ex || 'none'}.<br>Open metal sites: ${t.metalPerNm2.toFixed(2)} bonds/nm²; dangling linker ends: ${t.ligandPerNm2.toFixed(2)} bonds/nm². ` +
    `These are where solvent, modulators or capping agents bind.`;
  $('chip').hidden = false;
  $('chip').textContent = `${cry.name} · ${cry.families[surf.fam].label} surface · ${t.label}`;
}
$('sfFam').onchange = () => surfaceFace(+$('sfFam').value);
$('sfTerm').onchange = () => { surf.termIndex = +$('sfTerm').value; drawSurface(); };
['sfDepth', 'sfWidth'].forEach(id => ($(id).onchange = () => withBusy('Cutting the surface', async () => { await nextFrame(); drawSurface(true); })));
['sfPlane', 'sfHalo', 'sfH'].forEach(id => ($(id).onchange = () => drawSurface()));
$('sfCut').oninput = () => drawSurface();
$('sfTop').onclick = () => { surf.view = 'top'; v.explicitView = true; drawSurface(true); };
$('sfSide').onclick = () => { surf.view = 'side'; v.explicitView = true; drawSurface(true); };
$('sfTilt').onclick = () => { surf.view = 'tilt'; v.explicitView = true; drawSurface(true); };
$('sfBack').onclick = () => { setStep('faces'); drawCrystal(true); };
window.mofTilerSurface = { open: fam => openSurface(fam), term: k => { surf.termIndex = k; $('sfTerm').value = k; drawSurface(); }, view: w => { surf.view = w; drawSurface(true); }, info: () => surf && { terms: surf.terms, cuts: surf.slab?.cuts, exposed: surf.slab && [...surf.slab.exposed] } };

// ------------------------------------------------------------ growth video
// One frame of the growth: the 3D view plus a scale bar and the crystal size.
let growth = null;
function makeGrowth(options = {}) {
  if (!cry) throw new Error('open the Crystal mode first');
  const one = $('cryOneColor').checked;
  growth = new Growth(v, cry, { colors: cry.families.map((_, i) => (one ? $('cryColor').value : cry.colors[i])), ...options });
  return growth;
}
async function growthFrameImage(k, width, height, canvas = null) {
  const info = growth.renderFrame(k);
  const img = new Image();
  img.src = v.renderImage(width, height);
  await img.decode();
  const c = canvas || document.createElement('canvas');
  c.width = width; c.height = height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const u = height / 1080;
  const bar = scaleBar(info.visibleHeight, height, width);
  g.fillStyle = LOOK.text; g.strokeStyle = LOOK.text;
  g.fillRect(60 * u, height - 90 * u, bar.px, 10 * u);
  g.font = `${30 * u}px "IBM Plex Sans", Helvetica, Arial, sans-serif`;
  g.fillText(bar.text, 60 * u, height - 105 * u);
  g.font = `600 ${34 * u}px "IBM Plex Sans", Helvetica, Arial, sans-serif`;
  g.fillText(`${cry.name}`, 60 * u, 80 * u);
  g.font = `${28 * u}px "IBM Plex Sans", Helvetica, Arial, sans-serif`;
  const w = info.weights;
  const what = w.cages > 0.5 ? 'cages of the natural tiling' : w.cells > 0.5 ? 'unit cells' : 'crystal faces';
  g.fillText(`size ${formatLength(info.size)} · ${what}`, 60 * u, 122 * u);
  const ch = growth.o.change;
  if (ch) {
    // name the rate change once the crystal has reached that size
    const changed = cry.families.map((f, i) => [f, ch.mult[i] / cry.mult[i]]).filter(([, r]) => Math.abs(r - 1) > 1e-6);
    const text = `rates changed at ${formatLength(ch.atSize)}: ` + changed.map(([f, r]) => `${f.label} ×${+r.toPrecision(2)}`).join(', ');
    const fade = Math.min(1, Math.max(0, (Math.log10(info.size / ch.atSize)) / 0.08));
    if (fade > 0) { g.globalAlpha = fade; g.fillText(text, 60 * u, 160 * u); g.globalAlpha = 1; }
  }
  return { url: canvas ? null : c.toDataURL('image/png'), info };
}
window.mofTilerGrowth = {
  // o.changeAt (Angstrom) and o.changeRates ({label or hkl digits: multiplier}): new rates
  // from that size on, e.g. a modulator added part-way through the synthesis
  make: o => {
    o = { ...o };
    if (o.changeAt && o.changeRates) {
      const mult = [...cry.mult];
      for (const [lab, m] of Object.entries(o.changeRates)) {
        const i = cry.families.findIndex(f => f.label === lab || f.hkl.join('') === lab);
        if (i >= 0) mult[i] = m;
      }
      o.change = { atSize: o.changeAt, mult };
    }
    delete o.changeAt; delete o.changeRates;
    const gr = makeGrowth(o); return { frames: gr.frames, a: gr.a };
  },
  frame: async (k, w, h) => (await growthFrameImage(k, w, h)).url,
};

function growthOptions() {
  const [w, h] = $('grRes').value.split('x').map(Number);
  const o = { startCells: +$('grStart').value, endSize: +$('grEnd').value, seconds: +$('grSec').value, fps: 30,
    orbit: +$('grOrbit').value, bob: +$('grBob').value };
  if ($('grChange').checked && $('grFam').value !== '') {
    o.changeAt = +$('grAt').value * 10;
    o.changeRates = { [cry.families[+$('grFam').value].label]: Math.pow(10, +$('grMult').value) * cry.mult[+$('grFam').value] };
  }
  return { o, w, h };
}
function fillGrowFamilies() {
  if (!cry) return;
  const sel = $('grFam'), cur = sel.value;
  sel.innerHTML = '';
  for (const i of cry.order.slice(0, 12)) sel.add(new Option(cry.families[i].label, i));
  if (cur) sel.value = cur;
}
$('grMult').oninput = () => ($('grMultV').textContent = '×' + Math.pow(10, +$('grMult').value).toFixed(2));
// Frames drawn one by one into an H.264 MP4 of exactly n / fps seconds (WebCodecs + mp4-muxer).
// frame(k) -> a canvas of w x h; progress(k); stop() -> true to stop early.
async function encodeMP4(n, fps, w, h, frame, progress = () => {}, stop = () => false) {
  if (!window.VideoEncoder) throw new Error('this browser cannot encode video (WebCodecs)');
  const { Muxer, ArrayBufferTarget } = await import('./vendor/mp4-muxer.mjs');
  const codec = w * h > 1920 * 1088 ? 'avc1.640034' : 'avc1.640028';
  const cfg = { codec, width: w, height: h, bitrate: Math.round(w * h * fps * 0.15), framerate: fps };
  if (!(await VideoEncoder.isConfigSupported(cfg)).supported) throw new Error('H.264 encoding not available in this browser');
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: w, height: h, frameRate: fps }, fastStart: 'in-memory' });
  let fail = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => (fail = e) });
  enc.configure(cfg);
  for (let k = 0; k < n && !stop() && !fail; k++) {
    const canvas = await frame(k);
    const vf = new VideoFrame(canvas, { timestamp: Math.round(k * 1e6 / fps), duration: Math.round(1e6 / fps) });
    enc.encode(vf, { keyFrame: k % (fps * 2) === 0 });
    vf.close();
    if (enc.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 0));
    progress(k);
  }
  await enc.flush();
  if (fail) throw fail;
  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}
let grStop = false;
async function runGrowth(record) {
  if (!cry) return;
  const { o, w, h } = growthOptions();
  window.mofTilerGrowth.make(o);
  const n = growth.frames;
  const canvas = document.createElement('canvas');
  // preferred: encode frames with exact timestamps (WebCodecs + MP4), so the video has the
  // set length however long each frame takes to draw; else the browser's recorder
  if (record && window.VideoEncoder) {
    grStop = false; $('grStop').disabled = false; $('grPlay').disabled = $('grRec').disabled = true;
    busy('Recording');
    try {
      const blob = await encodeMP4(n, growth.o.fps, w, h, async k => { await growthFrameImage(k, w, h, canvas); return canvas; }, k => progress(`Recording: frame ${k + 1} of ${n}`), () => grStop);
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${cry.name}-growth.mp4`; a.click();
    } catch (err) {
      toast('Could not record: ' + err.message, 6000);
    } finally {
      done(); $('grStop').disabled = true; $('grPlay').disabled = $('grRec').disabled = false; drawCrystal(true);
    }
    return;
  }
  let rec = null, chunks = [], track = null;
  if (record) {
    const stream = canvas.captureStream(0);
    track = stream.getVideoTracks()[0];
    const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
    if (!type) { toast('This browser cannot record video', 5000); return; }
    rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.round(w * h * 30 * 0.12) });
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.start();
  }
  grStop = false; $('grStop').disabled = false; $('grPlay').disabled = $('grRec').disabled = true;
  try {
    for (let k = 0; k < n && !grStop; k++) {
      const t0 = performance.now();
      if (record) {
        await growthFrameImage(k, w, h, canvas);
        track.requestFrame();
      } else growth.renderFrame(k);
      if (k === 0) busy('Playing'); progress(`${record ? 'Recording' : 'Playing'}: frame ${k + 1} of ${n}`);
      const wait = 1000 / growth.o.fps - (performance.now() - t0);
      await new Promise(r => setTimeout(r, Math.max(0, wait)));
    }
  } finally {
    done();
    $('grStop').disabled = true; $('grPlay').disabled = $('grRec').disabled = false;
    if (rec) {
      await new Promise(r => { rec.onstop = r; rec.stop(); });
      const blob = new Blob(chunks, { type: rec.mimeType });
      const ext = rec.mimeType.includes('mp4') ? 'mp4' : 'webm';
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${cry.name}-growth.${ext}`; a.click();
    }
    drawCrystal(true);
  }
}
// the growth video as a file, for the API: o = mofTilerGrowth.make options plus {w, h}
async function growthVideoFile(o = {}) {
  const { w = 1920, h = 1080, ...rest } = o;
  window.mofTilerGrowth.make(rest);
  const canvas = document.createElement('canvas'), n = growth.frames;
  busy('Recording the growth');
  try {
    const data = await encodeMP4(n, growth.o.fps, w, h, async k => { await growthFrameImage(k, w, h, canvas); return canvas; }, k => progress(`Recording: frame ${k + 1} of ${n}`));
    return { name: `${cry.name}-growth.mp4`, type: 'video/mp4', data };
  } finally { done(); drawCrystal(true); }
}
$('grPlay').onclick = () => runGrowth(false);
$('grRec').onclick = () => runGrowth(true);
$('grStop').onclick = () => (grStop = true);

// ------------------------------------------------------------ look: colours, sheen, lighting
function redraw() {
  if (mode === 'atoms') { if (st) draw(false); }
  else if (mode === 'net') { if (v.data?.nets) drawNets(false); }
  else if (mode === 'crystal') { if (viewKind === 'surface' && surf) drawSurface(false); else if (cry) drawCrystal(false); }
  else if (v.data) v.build(false);
}
onLook(() => redraw());
const LOOK_SLIDERS = { lkRough: 'roughness', lkCoat: 'clearcoat', lkEnv: 'env', lkMetal: 'metalness', lkKey: 'key', lkFill: 'fill', lkFog: 'fog', lkAO: 'ao', lkShadow: 'shadows' };
function syncLookUI() {
  document.querySelectorAll('input[name=finish]').forEach(r => (r.checked = r.value === LOOK.finish));
  document.querySelectorAll('input[name=bg]').forEach(r => (r.checked = r.value === LOOK.bg));
  for (const [id, k] of Object.entries(LOOK_SLIDERS)) $(id).value = LOOK[k] ?? 0;
  $('lkDir').value = LOOK.lightDir.join(',');
  $('lkBg').value = LOOK.background; $('background').value = LOOK.background;
  $('lkText').value = LOOK.text; $('lkOutline').value = LOOK.outline; $('lkCell').value = LOOK.cellLines;
  $('lkPalette').value = LOOK.palette; showSwatches();
}
function showSwatches() {
  $('lkSwatches').innerHTML = (PALETTES[$('lkPalette').value] || []).map(c => `<span style="background:${c}"></span>`).join('');
}
for (const [k, name] of Object.entries(PALETTE_NAMES)) $('lkPalette').add(new Option(name, k));
document.querySelectorAll('input[name=finish]').forEach(r => (r.onchange = () => { setLook({ finish: r.value }); syncLookUI(); }));
document.querySelectorAll('input[name=bg]').forEach(r => (r.onchange = () => { setLook({ bg: r.value }); syncLookUI(); }));
for (const [id, k] of Object.entries(LOOK_SLIDERS)) $(id).oninput = () => {
  // moving a finish slider makes a custom finish
  if (['roughness', 'clearcoat', 'env', 'metalness'].includes(k)) { document.querySelectorAll('input[name=finish]').forEach(r => (r.checked = false)); setLook({ [k]: +$(id).value, finish: 'custom', flat: false }); }
  else setLook({ [k]: +$(id).value });
};
$('lkDir').onchange = () => setLook({ lightDir: $('lkDir').value.split(',').map(Number) });
$('lkBg').oninput = () => { document.querySelectorAll('input[name=bg]').forEach(r => (r.checked = false)); setLook({ background: $('lkBg').value, transparent: false, bg: 'custom' }); };
$('lkText').oninput = () => setLook({ text: $('lkText').value });
$('lkOutline').oninput = () => setLook({ outline: $('lkOutline').value });
$('lkCell').oninput = () => setLook({ cellLines: $('lkCell').value });
$('lkPalette').onchange = () => { showSwatches(); setLook({ palette: $('lkPalette').value }); };
$('lkApply').onclick = () => {
  const name = $('lkPalette').value;
  if (mode === 'tiles' && v.data) {
    v.opts.colors = paletteColors(v.data.types.length, name);
    $('types').querySelectorAll('input[type=color]').forEach((inp, i) => (inp.value = v.opts.colors[i]));
    v.build(false);
  } else if (mode === 'net' && v.data?.nets) {
    const types = [...new Set(v.data.nets.crystal.types || [])];
    const cols = paletteColors(types.length, name);
    for (const k of Object.keys(nTypeColors)) delete nTypeColors[k];
    types.forEach((t, i) => (nTypeColors[t] = cols[i]));
    document.querySelectorAll('#ntypes input[type=color]').forEach((inp, i) => types[i] !== undefined && (inp.value = cols[i]));
    drawNets(false);
  } else if (mode === 'crystal' && cry) {
    cry.colors = paletteColors(cry.families.length, name);
    $('families').dataset.key = ''; drawCrystal(false);
  } else toast('Atoms are coloured by element (Colours step); palettes recolour tiles, net vertex types and crystal faces.', 5000);
};
$('lkSave').onclick = () => download(JSON.stringify({ look: { ...LOOK } }, null, 2), 'look.json', 'application/json');
$('lkLoad').onchange = async e => { const o = JSON.parse(await e.target.files[0].text()); setLook(o.look || o); syncLookUI(); };
$('lkReset').onclick = () => { setLook({ ...LOOK_DEFAULTS }); syncLookUI(); };
$('grBrick').oninput = () => { if (growth) growth.o.cellColor = $('grBrick').value; };
syncLookUI();

// ------------------------------------------------------------ labels, vector export, figures
// What the labels of the current view show, measured with the camera of the picture being
// made (project: world -> frame units; view: {rect, camera, visibleHeight}).
const ELEMENT_ORDER = el => (el === 'H' ? 5 : el === 'C' ? 1 : el === 'N' ? 2 : el === 'O' ? 3 : isMetal(el) ? 0 : 4);
function elementLegend(els) {
  const list = [...new Set(els)].sort((a, b) => ELEMENT_ORDER(a) - ELEMENT_ORDER(b) || a.localeCompare(b));
  return list.map(el => ({ color: elementColors[el] || element(el).color, runs: el, shape: 'circle' }));
}
function cellAxes(cell, camera) {
  // cell: rows are a, b, c (Cartesian)
  const q = camera.quaternion.clone().invert();
  return ['a', 'b', 'c'].map((label, k) => {
    const d = new THREE_V(...cell[k]).normalize().applyQuaternion(q);
    return { label, dx: d.x, dy: -d.y };
  });
}
function labelContext(project, view) {
  const ctx = { faces: null, axes: null, len: null, legend: null };
  const perUnit = view.visibleHeight / view.rect.h;
  const cam = view.camera;
  if (mode === 'atoms' && st) {
    const showH = atomOpts().showHydrogens;
    ctx.legend = { items: elementLegend(st.atoms.filter(a => showH || a.el !== 'H').map(a => a.el)) };
    const po = atomOpts().pores;
    if (po) ctx.legend.items.push(...po.kinds.map((k, i) => ({ color: PORE_COLORS[i % PORE_COLORS.length], runs: `pore Ø ${k.d.toFixed(1)} Å`, shape: 'circle' })));
    ctx.len = perUnit;
    ctx.axes = cellAxes([0, 1, 2].map(k => st.cell.map(r => r[k])), cam);
  } else if (mode === 'tiles' && v.data) {
    const shown = new Set(v.shownTiles.map(t => t.tile.type));
    ctx.legend = { items: v.data.types.map((t, i) => ({ i, t })).filter(({ i }) => shown.has(i))
      .map(({ i, t }) => ({ color: v.opts.colors[i], runs: symbolRuns(t.symbol), shape: 'square' })) };
    if (v.data.frame === 'crystal') ctx.len = perUnit;
    ctx.axes = cellAxes(v.data.cell, cam);
  } else if (mode === 'net' && v.data?.nets) {
    ctx.axes = cellAxes(v.data.nets.crystal.cell, cam);
  } else if (mode === 'crystal' && viewKind === 'surface' && surf?.slab) {
    ctx.legend = { items: [...elementLegend(surf.slab.atoms.map(a => a.el)), { color: $('sfCut').value, runs: 'broken bond', shape: 'line' }] };
    ctx.len = perUnit;
  } else if (mode === 'crystal' && cry?.shape) {
    const one = $('cryOneColor').checked;
    const colorOf = i => (one ? $('cryColor').value : cry.colors[i]);
    const tot = cry.shape.areaByFamily.reduce((a, b) => a + b, 0);
    if (!one) ctx.legend = { items: cry.order.filter(i => cry.shape.areaByFamily[i] / tot > 0.005)
      .map(i => ({ color: colorOf(i), runs: [...familyRuns(cry.families[i].label), { t: `  ${(100 * cry.shape.areaByFamily[i] / tot).toFixed(0)}%` }], shape: 'square' })) };
    ctx.axes = cellAxes(cry.cell, cam);
    cam.updateMatrixWorld();
    const camPos = cam.position, toward = new THREE_V(0, 0, 1).applyQuaternion(cam.quaternion);
    ctx.faces = [];
    for (const f of cry.shape.faces) {
      const c = f.polygon.reduce((a, p) => a.add(p), new THREE_V()).multiplyScalar(1 / f.polygon.length);
      const n = f.normal.clone().normalize();
      const look = cam.ortho ? toward : camPos.clone().sub(c).normalize();
      if (n.dot(look) < 0.25) continue;
      const P = f.polygon.map(project);
      let area = 0;
      for (let k = 0; k < P.length; k++) { const a = P[k], b = P[(k + 1) % P.length]; area += a[0] * b[1] - b[0] * a[1]; }
      const [x, y] = project(c);
      ctx.faces.push({ x, y, area: Math.abs(area) / 2, hkl: f.hkl, color: colorOf(f.family) });
    }
  }
  return ctx;
}
const hasContent = () => (mode === 'atoms' ? !!st : mode === 'net' ? !!v.data?.nets : mode === 'crystal' ? !!cry : !!v.data);

// ---- label settings (Image menu); they apply to saved pictures and show on the view
let labelsQueued = false;   // a redraw of the live labels is pending
const LBL_IDS = { legend: 'lbLegend', faces: 'lbFaces', scale: 'lbScale', axes: 'lbAxes' };
function labelOpts() {
  const o = { fontPt: +$('lbPt').value || 7, legendPos: $('lbPos').value, text: LOOK.text };
  for (const [k, id] of Object.entries(LBL_IDS)) o[k] = $(id).checked;
  return o;
}
function saveLabels() { try { localStorage.setItem('mofTiler.labels', JSON.stringify(labelOpts())); } catch {} scheduleLabels(); }
(() => {
  let saved = null; try { saved = JSON.parse(localStorage.getItem('mofTiler.labels') || 'null'); } catch {}
  // label size: saved, else what the image preset chose (set just before), else the default
  const o = { ...LABEL_DEFAULTS, fontPt: +$('lbPt').value || LABEL_DEFAULTS.fontPt, ...(saved || {}) };
  for (const [k, id] of Object.entries(LBL_IDS)) $(id).checked = !!o[k];
  $('lbPt').value = o.fontPt; $('lbPos').value = o.legendPos || 'tr';
})();
[...Object.values(LBL_IDS), 'lbPt', 'lbPos'].forEach(id => ($(id).onchange = saveLabels));
labelsReady = true;
const imgFormat = () => document.querySelector('input[name=imgFmt]:checked').value;
document.querySelectorAll('input[name=imgFmt]').forEach(r => (r.onchange = () => {
  const f = imgFormat();
  $('imgVecRow').hidden = f === 'png';
  $('png').textContent = `Save ${f.toUpperCase()}`;
}));

// ---- the labels drawn live over the view, at the proportions of the picture to be saved
function scheduleLabels() { if (!labelsQueued) { labelsQueued = true; requestAnimationFrame(drawLabels); } }
function drawLabels() {
  labelsQueued = false;
  const box = $('labels'), o = labelOpts();
  const any = Object.keys(LBL_IDS).some(k => o[k]);
  if (!any || !hasContent() || $('view').style.visibility === 'hidden') { box.innerHTML = ''; return; }
  const W = $('view').clientWidth, H = $('view').clientHeight;
  if (!W || !H) return;
  const [pw] = imgPixels(), docW = pw / +$('imgDpi').value * 72;
  const rect = v.split ? { x: 0, y: 0, w: W / 2, h: H } : { x: 0, y: 0, w: W, h: H };
  const cam = v.camera; cam.updateMatrixWorld();
  const project = p => { const q = p.clone().project(cam); return [rect.x + (q.x + 1) / 2 * rect.w, rect.y + (1 - q.y) / 2 * rect.h]; };
  const ctx = { W, H, ...labelContext(project, { rect, camera: cam, visibleHeight: v.visibleHeight() }) };
  const prims = annotationPrims(ctx, { x: 0, y: 0, w: W, h: H }, { ...o, fontPt: o.fontPt * W / docW, insetTop: $('chip').hidden ? 0 : 34 });
  box.innerHTML = toSVG(prims, W, H).replace(/^<\?xml[^>]*>\s*/, '');
}
v.onRender = scheduleLabels;
new ResizeObserver(scheduleLabels).observe($('view'));

// ---- saving the view: PNG (labels drawn on), SVG and PDF (vector shapes or the rendered image)
function exportBase() {
  return mode === 'atoms' ? (st?.source || 'structure').replace(/\.cif$/i, '') : mode === 'crystal' ? (cry?.name || 'crystal') + (viewKind === 'surface' ? '-surface' : '-shape') : (v.data?.name || 'tiling') + (mode === 'net' ? '-net' : '');
}
// one picture of the view: {prims (document units), W, H (points)} plus the raster url when made
function viewPicture(w, h, { vector, transparent }) {
  const dpi = +$('imgDpi').value, docW = w / dpi * 72, docH = h / dpi * 72;
  const oldT = LOOK.transparent;
  LOOK.transparent = transparent || oldT;
  if (mode === 'atoms') v.showStructure(st, atomOpts(), new Set(), false); else redraw();
  try {
    const r = v.vectorize(w, h, (project, view) => labelContext(project, view), { prims: vector });
    const ctx = { W: r.W, H: r.H, ...r.extra };
    let content, url = null;
    if (vector) content = [{ k: 'group', items: r.prims, s: docW / r.W, tx: 0, ty: 0, clip: [0, 0, docW, docH] }];
    else { url = v.renderImage(w, h); content = [{ k: 'image', x: 0, y: 0, w: docW, h: docH, url }]; }
    const labels = annotationPrims(ctx, { x: 0, y: 0, w: docW, h: docH }, { ...labelOpts(), background: transparent ? null : LOOK.background });
    return { prims: [...content, ...labels], labels, url, W: docW, H: docH, ctx, raw: r };
  } finally { LOOK.transparent = oldT; redraw(); }
}
// the view as a file: {name, data (Blob | string | bytes), type}
async function viewFile(fmt = 'png', { w, h, dpi, vector, transparent } = {}) {
  const [pw, ph] = imgPixels();
  w = w || pw; h = h || ph; dpi = dpi || +$('imgDpi').value;
  if (vector == null) vector = $('imgVector').value === 'vector';
  transparent = transparent ?? ($('imgTransparent').checked || LOOK.transparent);
  const oldDpi = $('imgDpi').value; $('imgDpi').value = dpi;
  try {
    const name = `${exportBase()}_${w}x${h}.${fmt}`;
    const pic = viewPicture(w, h, { vector: fmt !== 'png' && vector, transparent });
    const bg = transparent ? null : LOOK.background;
    if (fmt === 'png') {
      const url = pic.labels.length ? await svgToPng(toSVG(pic.prims, pic.W, pic.H), w, h) : pic.url;
      return { name, data: withDpi(url, dpi), type: 'image/png' };
    }
    if (fmt === 'svg') return { name, data: toSVG(pic.prims, pic.W, pic.H, { background: bg, title: exportBase() }), type: 'image/svg+xml' };
    return { name, data: await toPDF(pic.prims, pic.W, pic.H, { background: bg, title: exportBase() }), type: 'application/pdf' };
  } finally { $('imgDpi').value = oldDpi; }
}
async function exportView(fmt = 'png') {
  if (!hasContent()) { toast('Nothing to save yet.'); return; }
  const [w, h] = imgPixels();
  $('imageMenu').open = false;
  return withBusy(`Making the ${fmt.toUpperCase()} (${w} × ${h} px)`, async () => {
    try {
      const f = await viewFile(fmt);
      download(f.data, f.name, f.type); toast(`Saved ${f.name}`);
      return f.name;
    } catch (err) { toast('Could not save: ' + err.message, 6000); throw err; }
  });
}

// ---- orthographic view and the view lock (View menu)
$('vOrtho').onchange = () => v.setOrtho($('vOrtho').checked);
$('vLock').onchange = () => { v.lockView($('vLock').checked); toast($('vLock').checked ? `Locked: this direction, ${(v.visibleHeight() / 10).toFixed(1)} nm tall` : 'View unlocked'); };

// ---- the figure composer
const fig = new Figure();
const figUI = mountComposer(fig, $('figure'), { capture: p => capturePanel(p), download, toast, withBusy, withDpi });
const figCount = () => ($('figCount').textContent = fig.panels.length || '');
function panelName() {
  if (mode === 'atoms') return st?.name || 'structure';
  if (mode === 'tiles') return `${v.data?.name} tiling`;
  if (mode === 'net') return `${v.data?.name} net`;
  if (viewKind === 'surface') return `${cry?.name} ${cry?.families[surf.fam].label} surface`;
  return `${cry?.name} crystal`;
}
// the current view as a panel: a 2400-px image, vector shapes and its label context
async function capturePanel(aspect) {
  if (!hasContent()) { toast('Nothing to add: set up a view first.'); return null; }
  aspect = aspect || ($('view').clientWidth / $('view').clientHeight);
  const w = 2400, h = Math.round(2400 / aspect);
  return withBusy('Adding the view to the figure', async () => {
    const pic = viewPicture(w, h, { vector: true, transparent: true });
    // the image version, with a transparent background so it sits on the figure's
    const oldT = LOOK.transparent; LOOK.transparent = true; redraw();
    const clear = v.renderImage(w, h); LOOK.transparent = oldT; redraw();
    const thumbC = document.createElement('canvas'); thumbC.width = 128; thumbC.height = Math.round(128 / aspect);
    const im = new Image(); im.src = clear; await im.decode(); thumbC.getContext('2d').drawImage(im, 0, 0, thumbC.width, thumbC.height);
    const across = pic.ctx.len ? `${(pic.ctx.len * pic.ctx.W / 10).toFixed(1)} nm across` : '';
    return { name: panelName(), mode, aspect, raster: clear, thumb: thumbC.toDataURL(), prims: pic.raw.prims, W: pic.raw.W, H: pic.raw.H, ctx: pic.ctx,
      render: mode === 'tiles' || (mode === 'crystal' && viewKind === 'shape') ? 'vector' : 'image', caption: '', across, methods: methodsText() };
  });
}
$('addPanel').onclick = async () => {
  const p = await capturePanel(fig.panelAspect());
  if (p) { fig.panels.push(p); figUI.refresh(); figCount(); toast(`Added as panel ${String.fromCharCode(97 + fig.panels.length - 1)} — open Figure to arrange`); }
};
$('openFigure').onclick = () => { figUI.refresh(); $('figure').hidden = false; $('figure').focus(); };
new MutationObserver(figCount).observe($('figure'), { attributes: true, attributeFilter: ['hidden'] });

// ------------------------------------------------------------ section (cutaway) of any view
function currentCell() {
  // rows a, b, c (Cartesian) of the view's cell
  if (mode === 'atoms' && st) return [0, 1, 2].map(k => st.cell.map(r => r[k]));
  if (mode === 'tiles' && v.data) return v.data.cell;
  if (mode === 'net' && v.data?.nets) return v.data.nets.crystal.cell;
  if (mode === 'crystal' && cry) return cry.cell;
  return null;
}
function planeNormalOf(hkl, cell) {
  const [a, b, c] = cell.map(r => new THREE_V(...r));
  const V = a.dot(b.clone().cross(c));
  const as = b.clone().cross(c).divideScalar(V), bs = c.clone().cross(a).divideScalar(V), cs = a.clone().cross(b).divideScalar(V);
  return as.multiplyScalar(hkl[0]).add(bs.multiplyScalar(hkl[1])).add(cs.multiplyScalar(hkl[2])).normalize();
}
let sectionBase = null;     // {c, R} of the content when the section was switched on
function applySection() {
  if (!$('vSection').checked || !hasContent()) { v.section = null; sectionBase = null; redraw(); return; }
  if (!sectionBase) { v.section = null; redraw(); const s = v.bounds(); sectionBase = s ? { c: s.center.clone(), R: s.radius } : { c: v.controls.target.clone(), R: v.visibleHeight() / 2 }; }
  let n;
  if ($('vSecDir').value === 'hkl') {
    const hkl = $('vSecHkl').value.trim().split(/[\s,]+/).map(Number);
    const cell = currentCell();
    if (hkl.length !== 3 || hkl.some(isNaN) || hkl.every(x => x === 0) || !cell) { toast('Give three Miller indices, e.g. 1 1 0'); return; }
    n = planeNormalOf(hkl, cell);
  } else n = v.camera.position.clone().sub(v.controls.target).normalize();
  v.section = { n, p: sectionBase.c.clone().addScaledVector(n, +$('vSecDepth').value * sectionBase.R) };
  redraw();
}
$('vSection').onchange = () => { sectionBase = null; withBusy('Cutting', applySection); };
$('vSecDir').onchange = () => { $('vSecHklRow').hidden = $('vSecDir').value !== 'hkl'; if ($('vSection').checked) withBusy('Cutting', applySection); };
$('vSecHkl').onchange = () => $('vSection').checked && withBusy('Cutting', applySection);
$('vSecDepth').oninput = () => $('vSection').checked && applySection();
const apiSection = async (o = {}) => {
  // o: {on, along: 'view' | [h,k,l], depth: -1..1}
  if (o.along) { $('vSecDir').value = Array.isArray(o.along) ? 'hkl' : 'view'; if (Array.isArray(o.along)) $('vSecHkl').value = o.along.join(' '); $('vSecHklRow').hidden = $('vSecDir').value !== 'hkl'; }
  if (o.depth != null) $('vSecDepth').value = o.depth;
  if (o.on != null) { $('vSection').checked = !!o.on; sectionBase = null; }
  applySection(); await idle(); return { on: !!v.section };
};

// ------------------------------------------------------------ colour-vision preview
// Only the screen is filtered; saved files keep their real colours.
const SEE_NAMES = { deuter: 'Seeing as deuteranopia', protan: 'Seeing as protanopia', tritan: 'Seeing as tritanopia', grey: 'Seeing in greyscale' };
function setSee(k) {
  if (k) document.body.dataset.see = k; else delete document.body.dataset.see;
  $('vSee').value = k || ''; $('seeChip').hidden = !k; $('seeChip').textContent = (SEE_NAMES[k] || '') + ' · preview only';
}
$('vSee').onchange = () => setSee($('vSee').value);
const apiSee = k => { setSee(k); return k || 'normal'; };

// ------------------------------------------------------------ turntable videos of any view
// The camera turns about the view's own vertical axis through the orbit target: a full spin,
// or rocking back and forth. Labels (legend, scale bar, axes, face indices) move with the view.
const VIDEO_DEFAULTS = { motion: 'spin', degrees: 360, seconds: 8, fps: 30, w: 1920, h: 1080, labels: true, labelPt: 16 };
let vidStop = false;
function videoOptions() {
  const [w, h] = $('vdRes').value.split('x').map(Number);
  return { motion: document.querySelector('input[name=vdMotion]:checked').value, degrees: +$('vdDeg').value, seconds: +$('vdSec').value,
    fps: 30, w, h, labels: $('vdLabels').checked, labelPt: +$('vdPt').value };
}
function turntable(o) {
  o = { ...VIDEO_DEFAULTS, ...o };
  const c = v.camera, t = v.controls.target.clone();
  const start = { pos: c.position.clone(), up: c.up.clone() };
  const axis = new THREE_V(0, 1, 0).applyQuaternion(c.quaternion).normalize();
  const offset = c.position.clone().sub(t);
  const n = Math.max(2, Math.round(o.seconds * o.fps));
  const angleAt = k => {
    const f = k / n;
    return (o.motion === 'rock' ? (o.degrees / 2) * Math.sin(2 * Math.PI * f) : o.degrees * f) * Math.PI / 180;
  };
  const place = k => {
    const q = new THREE_Q().setFromAxisAngle(axis, angleAt(k));
    c.position.copy(t).add(offset.clone().applyQuaternion(q));
    c.up.copy(axis); c.lookAt(t); c.updateMatrixWorld();
    if (v.split) v.followCamera();
  };
  const restore = () => { c.position.copy(start.pos); c.up.copy(start.up); v.controls.update(); if (v.split) v.followCamera(); v.render(); };
  const canvas = document.createElement('canvas');
  const frame = k => {
    place(k);
    v.renderImage(o.w, o.h, canvas);
    if (o.labels) {
      const r = v.vectorize(o.w, o.h, (project, view) => labelContext(project, view), { prims: false });
      const ctx = { W: r.W, H: r.H, ...r.extra };
      const lo = labelOpts();
      drawPrims(canvas.getContext('2d'), annotationPrims(ctx, { x: 0, y: 0, w: o.w, h: o.h },
        { ...lo, fontPt: o.labelPt * o.w / 960, background: LOOK.transparent ? null : LOOK.background }));
    }
    return canvas;
  };
  return { n, o, frame, place, restore };
}
async function recordTurntable(o) {
  if (!hasContent()) throw new Error('nothing to show yet');
  const tt = turntable(o);
  vidStop = false;
  busy('Recording the turntable');
  try {
    return await encodeMP4(tt.n, tt.o.fps, tt.o.w, tt.o.h, async k => tt.frame(k), k => progress(`Recording: frame ${k + 1} of ${tt.n}`), () => vidStop);
  } finally { tt.restore(); done(); }
}
async function previewTurntable(o) {
  const tt = turntable(o);
  vidStop = false;
  try {
    for (let k = 0; k < tt.n && !vidStop; k++) {
      const t0 = performance.now();
      tt.place(k); v.render();
      await new Promise(r => setTimeout(r, Math.max(0, 1000 / tt.o.fps - (performance.now() - t0))));
    }
  } finally { tt.restore(); }
}
const vidName = o => `${exportBase()}-${o.motion === 'rock' ? 'rock' : 'turntable'}.mp4`;
$('vdPlay').onclick = () => { $('videoMenu').open = false; previewTurntable(videoOptions()); };
$('vdStop').onclick = () => (vidStop = true);
$('vdRec').onclick = async () => {
  $('videoMenu').open = false;
  const o = videoOptions();
  try { const blob = await recordTurntable(o); download(blob, vidName(o), 'video/mp4'); toast(`Saved ${vidName(o)}`); }
  catch (err) { toast('Could not record: ' + err.message, 6000); }
};
document.querySelectorAll('input[name=vdMotion]').forEach(r => (r.onchange = () => { $('vdDeg').value = r.value === 'rock' ? 40 : 360; }));
const apiVideo = async (o = {}) => { await idle(); const blob = await recordTurntable(o); return fileOut({ name: vidName({ ...VIDEO_DEFAULTS, ...o }), type: 'video/mp4', data: blob }); };

// ------------------------------------------------------------ project files
// One file with everything needed to reopen a figure later: the structure with its clean-up
// history, the tiling, every setting in the panels and menus, the look, the camera, the crystal
// rates, the surface being shown and the figure's panels.
const PROJECT_FORMAT = 'mof-tiler-project/1';
function uiState() {
  const values = {}, radios = {};
  document.querySelectorAll('#panel input[id], #panel select[id], .toolbar input[id], .toolbar select[id]').forEach(el => {
    if (el.type === 'file' || el.type === 'radio') return;
    values[el.id] = el.type === 'checkbox' ? el.checked : el.value;
  });
  document.querySelectorAll('#panel input[type=radio]:checked, .toolbar input[type=radio]:checked').forEach(el => (radios[el.name] = el.value));
  return { values, radios };
}
function setUiState({ values = {}, radios = {} }) {
  for (const [id, x] of Object.entries(values)) {
    const el = $(id); if (!el) continue;
    if (el.type === 'checkbox') el.checked = !!x;
    else if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === String(x))) continue;
    else el.value = x;
  }
  for (const [name, x] of Object.entries(radios)) {
    const el = document.querySelector(`input[type=radio][name="${name}"][value="${x}"]`); if (el) el.checked = true;
  }
}
function projectData() {
  const c = v.camera, t = v.controls.target;
  return {
    format: PROJECT_FORMAT, saved: new Date().toISOString(), app: window.mofTilerAPI?.version,
    mode, viewKind, ui: uiState(), look: { ...LOOK },
    structure: st ? st.toData() : null, elementColors: { ...elementColors },
    tiling: v.data ? { scene: v.data, opts: { ...v.opts } } : null,
    net: { typeColors: { ...nTypeColors } },
    crystal: cry ? { name: cry.name, labels: cry.families.map(f => f.label), mult: cry.mult, colors: cry.colors, view: cry.view || null } : null,
    surface: surf && viewKind === 'surface' ? { fam: surf.fam, termIndex: surf.termIndex, view: surf.view } : null,
    camera: { position: c.position.toArray(), target: t.toArray(), fov: c.fov, zoom: c.zoom, ortho: c.ortho,
      lock: v.lock ? { dir: v.lock.dir.toArray(), height: v.lock.height } : null },
    figure: { o: fig.o, panels: fig.panels },
  };
}
async function openProject(p) {
  if (typeof p === 'string') p = JSON.parse(p);
  if (p.format !== PROJECT_FORMAT) throw new Error('not a mof-tiler project file');
  busy('Opening the project');
  // wait for the work this starts (our own busy badge stays up)
  const settle = async () => { await nextFrame(); while (busyDepth > 1) await new Promise(r => setTimeout(r, 50)); await nextFrame(); };
  try {
    setLook(p.look || {}); syncLookUI();
    setUiState(p.ui || {});
    // structure (with its edit history, so undo still works)
    st = p.structure ? Structure.fromData(p.structure) : null;
    elementColors = p.elementColors || {}; sel = new Set();
    // tiling: the scene, then its options (colours, hidden tiles, cluster)
    if (p.tiling) {
      showScene(p.tiling.scene, true);
      Object.assign(v.opts, p.tiling.opts);
      $('types').querySelectorAll('.type').forEach((row, i) => {
        const [cb, col, ts] = row.querySelectorAll('input');
        cb.checked = !v.opts.hidden.includes(i); col.value = v.opts.colors[i] || col.value;
        ts.value = i in (v.opts.typeShells || {}) ? v.opts.typeShells[i] : '';
      });
      syncTiling(); tileRefresh();
    } else v.data = null;
    nTypeColors = p.net?.typeColors || {};
    atomsAvailability?.();
    // mode; Crystal recomputes the faces, then takes the saved rates and colours
    setMode(p.mode || 'atoms');
    await settle();
    if (p.mode === 'crystal' && p.crystal) {
      for (let k = 0; k < 600 && !cry?.shape; k++) await new Promise(r => setTimeout(r, 100));
      if (cry) {
        p.crystal.labels.forEach((lab, j) => {
          const i = cry.families.findIndex(f => f.label === lab);
          if (i >= 0) { cry.mult[i] = p.crystal.mult[j]; cry.colors[i] = p.crystal.colors[j]; }
        });
        cry.view = p.crystal.view || undefined;
        $('families').dataset.key = ''; drawCrystal(false);
        if (p.surface) {
          openSurface(p.surface.fam); await settle();
          surf.termIndex = p.surface.termIndex; $('sfTerm').value = p.surface.termIndex; surf.view = p.surface.view; drawSurface(false);
        }
      }
    }
    // camera, projection and lock
    const cam = p.camera;
    if (cam) {
      $('vOrtho').checked = !!cam.ortho; v.camera.zoom = 1; v.setOrtho(!!cam.ortho);
      v.camera.position.fromArray(cam.position); v.controls.target.fromArray(cam.target);
      v.camera.fov = cam.fov; v.camera.zoom = cam.zoom || 1; v.camera.updateProjectionMatrix(); v.controls.update();
      v.lock = cam.lock ? { dir: new THREE_V(...cam.lock.dir), height: cam.lock.height } : null; $('vLock').checked = !!cam.lock;
      if (v.split) v.followCamera();
      v.render();
    }
    // figure
    if (p.figure) { Object.assign(fig.o, p.figure.o); fig.panels = p.figure.panels || []; figUI.refresh(); figCount(); }
    saveLabels(); imgInfo(); updateEmpty();
    toast(`Opened the project (saved ${new Date(p.saved).toLocaleString()})`, 4000);
  } finally { done(); }
}
const projectName = () => (st?.name || v.data?.name || cry?.name || 'figure') + '.moftiler.json';
$('mSaveProject').onclick = () => { $('fileMenu').open = false; download(JSON.stringify(projectData()), projectName(), 'application/json'); toast(`Saved ${projectName()}`); };
$('mOpenProject').onclick = () => { $('fileMenu').open = false; $('projFile').click(); };
$('projFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await openProject(await f.text()); } catch (err) { toast('Could not open: ' + err.message, 6000); } e.target.value = ''; };
const apiProject = {
  save: async () => fileOut({ name: projectName(), type: 'application/json', data: JSON.stringify(projectData()) }),
  data: () => projectData(),
  async open(p) { if (typeof p === 'string' && !p.trim().startsWith('{')) p = await (await fetch(p)).text(); await openProject(p); await idle(); return window.mofTilerAPI.state(); },
};

// ------------------------------------------------------------ methods text for the supporting information
// A draft methods paragraph for the supporting information, describing the current view.
// References are named briefly; full entries are in docs/REFERENCES.md.
function methodsText() {
  const proj = v.camera.ortho ? 'an orthographic projection' : 'a perspective projection';
  const tool = 'mof-tiler (https://github.com/PolyNicolaas/mof-tiler)';
  if (mode === 'tiles' && v.data) {
    const types = v.data.types.map(t => t.symbol).join(', ');
    return `The underlying net of ${v.data.name} was identified with CrystalNets.jl (Zoubritzky and Coudert, 2022) and its natural tiling ` +
      `(Blatov, Delgado-Friedrichs, O'Keeffe and Proserpio, 2007) was computed with ${tool}. The tiling has the signature ${v.data.signature} ` +
      `and the tile types ${types}. Tiles are drawn shrunk to ${Math.round(v.opts.shrink * 100)}% about their centres, with ${proj}.`;
  }
  if (mode === 'crystal' && viewKind === 'surface' && surf?.slab) {
    const f = cry.families[surf.fam], t = surf.terms[surf.termIndex];
    return `The ${f.label} surface of ${cry.name} was cut with ${tool} keeping nodes and linkers whole (building units split at metal–ligand bonds). ` +
      `The termination shown (${t.label}) breaks ${surf.slab.totalPerNm2.toFixed(2)} bonds per nm² of surface. Drawn with ${proj}.`;
  }
  if (mode === 'crystal' && cry?.shape) {
    const model = document.querySelector('input[name=cryModel]:checked').value;
    const tot = cry.shape.areaByFamily.reduce((a, b) => a + b, 0);
    const faces = cry.order.filter(i => cry.shape.areaByFamily[i] / tot > 0.01).map(i => `${cry.families[i].label} (${(100 * cry.shape.areaByFamily[i] / tot).toFixed(0)}% of the surface)`).join(', ');
    const changed = cry.families.filter((f, i) => Math.abs(cry.mult[i] - 1) > 1e-6).map(f => `${f.label} ×${+cry.mult[cry.families.indexOf(f)].toPrecision(2)}`);
    return `The crystal shape of ${cry.name} was predicted with ${tool} as the Wulff construction (Wulff, 1901) of face families up to Miller index ${$('cryMax').value}, ` +
      `with growth rates ${model === 'bfdh' ? 'proportional to 1/d_hkl, including systematic absences (Donnay and Harker, 1937)' : 'from the number of framework links made per growth slice (Hartman and Perdok, 1955)'}` +
      `${changed.length ? `, adjusted for ${changed.join(', ')}` : ''}. The predicted crystal is bounded by ${faces}.`;
  }
  if (mode === 'net' && v.data?.nets) return `The underlying net of ${v.data.name} was identified with CrystalNets.jl (Zoubritzky and Coudert, 2022) and drawn with ${tool} next to its reference embedding, with ${proj}.`;
  if (mode === 'atoms' && st) return `The structure of ${st.name} is drawn with ${tool} from its CIF${st.history?.length ? ` after ${st.history.length} recorded clean-up edits (listed in the exported CIF)` : ''}, with ${proj}.`;
  return '';
}

// ------------------------------------------------------------ one API for agents and scripts
// Everything a person can do for a figure, as calls that return plain data. Files come back
// as base64 (no download dialogs). window.mofTilerAPI.help() lists the calls; the guide is
// docs/FIGURES.md. Older objects (mofTiler, mofTilerCrystal, mofTilerSurface, mofTilerGrowth,
// mofTilerUI) still work.
const b64 = async data => {
  const blob = data instanceof Blob ? data : new Blob([data]);
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
};
const idle = async () => { await nextFrame(); while (busyDepth > 0) await new Promise(r => setTimeout(r, 50)); await nextFrame(); };
const fileOut = async f => ({ name: f.name, type: f.type, bytes: (f.data.size ?? f.data.length), base64: await b64(f.data) });
function setChecked(id, on) { $(id).checked = !!on; $(id).dispatchEvent(new Event('change')); }
window.mofTilerAPI = {
  version: '0.3',
  help: () => `mof-tiler API (all calls async unless noted). Guide: docs/FIGURES.md
  state()                                   what is loaded and shown
  openCIF(text, name) | openCIFUrl(url)     a crystal structure (Atoms mode)
  openTiling(sceneJson | url)               a tiling made by the engine (Tiles mode)
  mode('atoms'|'net'|'tiles'|'crystal')
  view({along:[u,v,w] | 'a'|'b'|'c', tileAxis:'vertex'|'face'|'antiface', ortho:bool, lock:bool, fit:true})
  tiles({shells, cutFront, centerType, shrink, bulge, edgeWidth, tileOpacity, hidden:[types], colors:[..]})
  atoms({style:'ballstick'|'stick'|'spacefill', hydrogens:bool, cells:[a,b,c], cellEdges:bool})
  crystal({model:'bfdh'|'net', rates:{'{111}':0.5,...}, oneColor:'#hex'|false})
  surface(familyLabel, {termination, view:'top'|'side'|'tilt'})
  look({finish, bg, palette, background, text, outline, ...})       (look.js LOOK keys)
  labels({legend, faces, scale, axes, fontPt, legendPos:'tr'|'tl'|'br'|'bl'})
  picture(fmt='png'|'svg'|'pdf', {w, h, dpi, vector, transparent}) -> {name, type, bytes, base64}
  figure.set({target, width, columns, gap, aspect, letters, letterPt, letterPos, fontPt, captions, title, background, labels})
  figure.targets()                          (sync) journal and slide sizes
  figure.add({caption, render:'vector'|'image'}) -> panel index
  figure.list() (sync) | figure.remove(i) | figure.clear() | figure.open() | figure.close()
  figure.export(fmt='pdf'|'svg'|'png', {dpi}) -> {name, type, bytes, base64}
  figure.methods() (sync)                   methods text for every panel, for the SI
  methods(): a methods paragraph for the SI describing the current view (sync)
  project.save() -> file | project.data() (sync) | project.open(jsonText | object | url)
  video({motion:'spin'|'rock', degrees, seconds, fps, w, h, labels}) -> {name, type, bytes, base64}
  growthVideo({w, h, seconds, fps, startCells, endSize, orbit, bob, changeAt, changeRates}) -> MP4 file (Crystal)
  see(''|'deuter'|'protan'|'tritan'|'grey')  colour-vision preview of the screen (sync)
  section({on, along:'view'|[h,k,l], depth:-1..1})   cut away part of any view
  cagesCrystal({across:6, cut:false})       the predicted crystal built from the tiling's cages (Tiles)
  pores({show, opacity, compute}) -> [{diameter, perCell}]   largest empty spheres (Atoms)`,
  state: () => ({
    mode, loaded: { structure: st?.name || null, tiling: v.data?.name || null, signature: v.data?.signature || null, crystal: cry?.name || null },
    view: { ortho: v.camera.ortho, locked: !!v.lock, heightAngstrom: +v.visibleHeight().toFixed(2), kind: mode === 'crystal' ? viewKind : mode },
    labels: labelOpts(), figure: { panels: fig.panels.length, size: fig.panels.length ? fig.sizeText() : null, target: fig.o.target },
    busy: busyDepth > 0,
  }),
  async openCIF(text, name = 'structure.cif') { setMode('atoms'); await loadCifText(text, name); await idle(); return this.state(); },
  async openCIFUrl(url) { return this.openCIF(await (await fetch(url)).text(), url.split('/').pop()); },
  async openTiling(scene) { if (typeof scene === 'string') scene = await (await fetch(scene)).json(); showScene(scene); await idle(); return this.state(); },
  async mode(m) { setMode(m); await idle(); if (m === 'crystal') { for (let k = 0; k < 600 && !cry?.shape; k++) await new Promise(r => setTimeout(r, 100)); } return this.state(); },
  async view(o = {}) {
    if (o.ortho != null) { $('vOrtho').checked = !!o.ortho; v.setOrtho(!!o.ortho); }
    if (o.along) {
      const d = typeof o.along === 'string' ? { a: [1, 0, 0], b: [0, 1, 0], c: [0, 0, 1] }[o.along] : o.along;
      if (mode === 'crystal' && cry) { cry.view = [0, 1, 2].map(k => d[0] * cry.cell[0][k] + d[1] * cry.cell[1][k] + d[2] * cry.cell[2][k]); v.explicitView = true; drawCrystal(true); }
      else v.viewAlong(d);
    }
    if (o.tileAxis && mode === 'tiles') v.viewTileAxis(o.tileAxis);
    if (o.fit) $('fit').click();
    if (o.lock != null) { $('vLock').checked = !!o.lock; v.lockView(!!o.lock); }
    await idle(); return this.state().view;
  },
  async tiles(o = {}) {
    const ui = { shells: 'shells', cutFront: 'cutFront', centerType: 'centerType' };
    for (const [k, id] of Object.entries(ui)) if (o[k] != null) { if (k === 'cutFront') $(id).checked = o[k]; else $(id).value = o[k]; v.opts[k] = k === 'cutFront' ? !!o[k] : +o[k]; }
    const rest = Object.fromEntries(Object.entries(o).filter(([k]) => !(k in ui)));
    Object.assign(v.opts, rest); v.build(o.shells != null || o.centerType != null); syncTiling(); await idle(); return { types: v.data.types.map((t, i) => ({ i, symbol: t.symbol, color: v.opts.colors[i] })) };
  },
  async atoms(o = {}) {
    if (o.style) document.querySelector(`input[name=style][value=${o.style}]`).checked = true;
    if (o.hydrogens != null) $('showH').checked = o.hydrogens;
    if (o.cells) ['ra', 'rb', 'rc'].forEach((id, k) => ($(id).value = o.cells[k]));
    if (o.cellEdges != null) $('showCell').checked = o.cellEdges;
    draw(true); await idle(); return this.state();
  },
  async crystal(o = {}) {
    if (mode !== 'crystal') await this.mode('crystal');
    if (o.model) { document.querySelector(`input[name=cryModel][value=${o.model}]`).checked = true; setCrystalModel(); $('families').dataset.key = ''; }
    if (o.oneColor != null) { $('cryOneColor').checked = !!o.oneColor; if (o.oneColor) $('cryColor').value = o.oneColor; }
    for (const [lab, m] of Object.entries(o.rates || {})) window.mofTilerCrystal.setRate(lab, m);
    drawCrystal(true); await idle(); return window.mofTilerCrystal.get();
  },
  async surface(label, o = {}) {
    const i = cry.families.findIndex(f => f.label === label || f.hkl.join('') === String(label));
    if (i < 0) throw new Error('no face family ' + label);
    openSurface(i); await idle();
    if (o.termination != null) { surf.termIndex = o.termination; $('sfTerm').value = o.termination; drawSurface(); }
    if (o.view) { surf.view = o.view; v.explicitView = true; drawSurface(true); }
    await idle(); return window.mofTilerSurface.info();
  },
  async look(o) { setLook(o); syncLookUI(); await idle(); return { ...LOOK }; },
  labels(o = {}) {
    for (const [k, id] of Object.entries(LBL_IDS)) if (o[k] != null) $(id).checked = !!o[k];
    if (o.fontPt) $('lbPt').value = o.fontPt; if (o.legendPos) $('lbPos').value = o.legendPos;
    saveLabels(); return labelOpts();
  },
  async picture(fmt = 'png', o = {}) { await idle(); return fileOut(await viewFile(fmt, o)); },
  figure: {
    set(o = {}) { if (o.target) fig.setTarget(o.target); const { target, labels, ...rest } = o; Object.assign(fig.o, rest); if (labels) Object.assign(fig.o.labels, labels); figUI.refresh(); return { ...fig.o }; },
    targets: () => Object.fromEntries(Object.entries(TARGETS).map(([k, t]) => [k, t.name])),
    async add(o = {}) { await idle(); const p = await capturePanel(fig.panelAspect()); if (!p) return -1; Object.assign(p, o); fig.panels.push(p); figUI.refresh(); figCount(); return fig.panels.length - 1; },
    list: () => fig.panels.map((p, i) => ({ i, name: p.name, caption: p.caption, render: p.render, aspect: +p.aspect.toFixed(3), across: p.across })),
    remove(i) { fig.panels.splice(i, 1); figUI.refresh(); figCount(); return fig.panels.length; },
    clear() { fig.panels.length = 0; figUI.refresh(); figCount(); },
    methods: () => fig.methods(),
    open() { $('openFigure').click(); }, close() { $('figure').hidden = true; },
    async export(fmt = 'pdf', { dpi = 600 } = {}) {
      if (fmt === 'svg') return fileOut({ name: 'figure.svg', type: 'image/svg+xml', data: fig.svg() });
      if (fmt === 'pdf') return fileOut({ name: 'figure.pdf', type: 'application/pdf', data: await fig.pdf() });
      const { url } = await fig.png(dpi); return fileOut({ name: 'figure.png', type: 'image/png', data: withDpi(url, dpi) });
    },
  },
  methods: () => methodsText(),
  project: apiProject, video: apiVideo, growthVideo: async (o = {}) => { await idle(); return fileOut(await growthVideoFile(o)); },
  see: apiSee, section: apiSection, cagesCrystal: apiCages, pores: apiPores,
};

// ------------------------------------------------------------ start (address options used by tests and the agent)
updateEmpty();
const qs = new URLSearchParams(location.search);
if (qs.get('scene')) fetch(qs.get('scene')).then(r => r.json()).then(showScene);
if (qs.get('cif')) fetch(qs.get('cif')).then(r => r.text()).then(async t => {
  await loadCifText(t, qs.get('cif').split('/').pop());
  if (qs.get('panel')) { openStep = null; openPanel(qs.get('panel')); }
});
window.mofTilerUI = {
  drawNets, pickVertex: (i, side = 'crystal') => v.onPickVertex(i, side),
  selectTiles: keys => { tsel = new Set(keys); v.selectedTiles = tsel; v.build(false); tileRefresh(); },
  get shownTiles() { return v.shownTiles.map(t => t.key); },
  get structure() { return st; }, get busy() { return busyDepth > 0; }, draw, openPanel, setMode, showScene,
  setSelection: s => { sel = new Set(s); draw(false); },
};
