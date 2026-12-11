// Tiles and Net modes: tilings from the engine, the cluster, tile types, the net next to its reference, selecting and hiding tiles.
import { LOOK, NET_TYPE_COLORS, PALETTES, setLook } from '../look.js';
import { atomOpts } from './atoms.js';
import { apertureAvailability } from './apertures.js';
import { $, S, busy, done, download, progress, sym, toast, v, withBusy } from './core.js';
import { syncLookUI } from './lookPanel.js';
import { openPanel, updateEmpty } from './modes.js';
import { applySection } from './viewTools.js';

// ------------------------------------------------------------ tiling
const sliders = ['radius', 'shrink', 'bulge', 'bevel', 'edgeWidth', 'tileOpacity'];
// atoms can be drawn with the tiles when both are in the same crystal frame (same cell)
// the open structure has this cell (rows a, b, c), to 1% in each length
function sameCellAsStructure(cell) {
  if (!S.st || !cell) return false;
  const lens = cell.map(c => Math.hypot(...c)).sort((a, b) => a - b);
  const mine = S.st.cellParams.slice(0, 3).sort((a, b) => a - b);
  return lens.every((l, i) => Math.abs(l - mine[i]) / mine[i] < 0.01);
}
export function framesMatch() { return v.data?.frame === 'crystal' && sameCellAsStructure(v.data.cell); }
export function atomsAvailability() {
  apertureAvailability();
  const ok = framesMatch();
  $('showAtoms').disabled = !ok;
  if (!ok) { $('showAtoms').checked = false; v.opts.showAtoms = false; }
  $('atomsHint').textContent = ok ? `Atoms from ${S.st.source}; hydrogens follow the Atoms settings.`
    : !v.data ? '' : v.data.frame !== 'crystal' ? 'This tiling is in the ideal (symmetric) frame, not the crystal\'s, so atoms cannot be overlaid.'
    : 'Open the CIF this tiling was made from (Atoms mode) to show its atoms here.';
}
$('showAtoms').onchange = () => withBusy('Placing the atoms', () => {
  v.structure = S.st; v.atomOpts = { ...(v.atomOpts || {}), ...atomOpts() };
  v.set({ showAtoms: $('showAtoms').checked, ...($('atomsSel').checked && S.tsel.size ? { atomTiles: [...S.tsel] } : {}) });
});
$('atomsSel').onchange = () => withBusy('Placing the atoms', () => v.set({ atomTiles: $('atomsSel').checked && S.tsel.size ? [...S.tsel] : 'all' }));
$('atomMargin').oninput = () => v.set({ atomMargin: +$('atomMargin').value });
export function syncTiling() {
  for (const k of sliders) $(k).value = v.opts[k];
  $('showAtoms').checked = v.opts.showAtoms;
  const oc = v.opts.outlineColor;
  $('rimMode').value = !oc ? 'look' : oc === 'tile' ? 'tile' : 'one'; if (oc && oc !== 'tile') $('rimColor').value = oc;
  $('atomsSel').checked = Array.isArray(v.opts.atomTiles);
  $('atomMargin').value = v.opts.atomMargin ?? 1.5;
  $('shells').value = v.opts.shells; $('cutFront').checked = v.opts.cutFront;
}
export function showTilingChip() {
  if (!v.data) return;
  $('chip').hidden = false; $('chip').classList.remove('warn');
  $('chip').textContent = `${v.data.name} · ${sym(v.data.signature)}`;
}
export function showScene(data, stay = false) {
  if (!stay && S.mode !== 'tiles') {
    S.mode = 'tiles'; document.body.dataset.mode = 'tiles';
    document.querySelectorAll('.mode').forEach(b => b.classList.toggle('on', b.dataset.mode === 'tiles'));
    openPanel(null);
  }
  v.opts.shells = +$('shells').value; v.opts.cutFront = $('cutFront').checked;
  S.tsel = new Set(); hideHistory.length = 0;
  v.selectedTiles = S.tsel;
  $('clearShape').hidden = true;
  if (v.section) S.sectionBase = null;           // a section is re-placed on the new content
  v.load(data, { hiddenTiles: data.hiddenTiles || [] });
  if (v.section) applySection();
  tileRefresh();
  updateEmpty();
  $('types').innerHTML = ''; $('centerType').innerHTML = '';
  data.types.forEach((ty, i) => {
    const row = document.createElement('label'); row.className = 'type';
    row.innerHTML = `<input type="checkbox" checked><input type="color" value="${v.opts.colors[i]}">` +
      `<span><span class="mono">${sym(ty.symbol)}</span> <span class="hint">×${ty.count}</span></span>` +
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
    $('centerType').add(new Option(`${i + 1}: ${sym(ty.symbol)}`, i));
  });
  $('info').textContent = `${data.name}${data.group ? '  (' + data.group + ')' : ''}\nsignature: ${data.signature}\n\n${(data.log || []).join('\n')}`;
  if (S.mode === 'tiles') showTilingChip(); syncTiling(); atomsAvailability();
  netSetup();
  if (S.mode === 'net') { updateEmpty(); if (data.nets) drawNets(true); }
  // frame the new cluster by its outline (its bounding sphere leaves it cut off or small)
  if (S.mode === 'tiles' && !v.lock) requestAnimationFrame(() => v.fitTight());
}
for (const k of sliders) $(k).oninput = () => v.set({ [k]: parseFloat($(k).value) });
// the look of POV-Ray tiling posters: rounded edges, no rims, flat faces, metallic, saturated colours
export function posterLook() {
  setLook({ finish: 'poster' }); syncLookUI();
  const n = v.data?.types.length || 0, P = PALETTES.poster;
  v.set({ bevel: 0.12, bulge: 0, edgeWidth: 0, shrink: 0.95, ...(n ? { colors: Array.from({ length: n }, (_, i) => P[i % P.length]) } : {}) });
  syncTiling();
}
$('posterLook').onclick = posterLook;
// the tiles' rims: the Look's outline colour, one colour, or each tile's colour (darker)
const rimOpt = () => ($('rimMode').value === 'look' ? null : $('rimMode').value === 'tile' ? 'tile' : $('rimColor').value);
$('rimMode').onchange = () => v.set({ outlineColor: rimOpt() });
$('rimColor').oninput = () => { $('rimMode').value = 'one'; v.set({ outlineColor: rimOpt() }); };
$('shells').onchange = () => withBusy('Building the cluster', () => { v.opts.shells = +$('shells').value; v.build(true); });
// the centre tile alone (every type up to shell 0), or with its first shell of neighbours
$('centreOnly').onclick = () => withBusy('Building the cluster', () => {
  const ts = Object.fromEntries(v.data.types.map((_, i) => [i, 0]));
  v.opts.shells = 1; $('shells').value = 1; v.set({ typeShells: ts }); syncTypeShells(); v.fitTight();
});
$('centreShell').onclick = () => withBusy('Building the cluster', () => {
  v.opts.shells = 1; $('shells').value = 1; v.set({ typeShells: {} }); syncTypeShells(); v.fitTight();
});
function syncTypeShells() { document.querySelectorAll('#types .tshell').forEach((el, i) => (el.value = i in (v.opts.typeShells || {}) ? v.opts.typeShells[i] : '')); }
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
let nHighlight = null;
const netOpts = () => ({
  repeat: [+$('nra').value || 1, +$('nrb').value || 1, +$('nrc').value || 1],
  vertexRadius: +$('nvr').value, edgeRadius: +$('ner').value, edgeColor: $('nec').value,
  showCell: $('nshowCell').checked, showAtoms: $('nshowAtoms').checked, atomOpacity: +$('natomOp').value,
  typeColors: S.nTypeColors, highlight: nHighlight, edges: document.querySelector('input[name=nedges]:checked').value,
});
function netFramesMatch() { return sameCellAsStructure(v.data?.nets?.crystal.cell); }
function netSetup() {
  const n = v.data?.nets;
  nHighlight = null; S.nTypeColors = {};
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
    row.querySelector('input').oninput = e => { S.nTypeColors[t] = e.target.value; drawNets(false); };
    $('ntypes').appendChild(row);
  });
}
export function drawNets(reset) {
  const n = v.data?.nets; if (!n) return;
  v.structure = S.st; v.atomOpts = S.st ? atomOpts() : v.atomOpts;
  v.showNets(n, netOpts(), reset);
  const refName = (n.ideal.name || '').replace(/^.*:\s*/, '');
  $('labL').innerHTML = n.same_graph ? 'From the structure' : 'From the structure <b>(a different graph)</b>';
  $('labR').innerHTML = `Reference · <b>${refName}</b>${n.same_graph ? '' : ' (reported net)'}`;
  // the panel titles are drawn with the labels (on screen and in saved pictures)
  $('splitLine').hidden = false;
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
  if (S.openStep !== 'ncompare') { S.openStep = null; openPanel('ncompare'); }
};
['nra', 'nrb', 'nrc'].forEach(id => ($(id).onchange = () => withBusy('Drawing the nets', () => drawNets(true))));
['nvr', 'ner', 'nec', 'natomOp'].forEach(id => ($(id).oninput = () => drawNets(false)));
['nshowCell'].forEach(id => ($(id).onchange = () => drawNets(false)));
document.querySelectorAll('input[name=nedges]').forEach(r => (r.onchange = () => drawNets(false)));
$('nshowAtoms').onchange = () => withBusy('Placing the atoms', () => drawNets(false));
$('nfile').onchange = e => withBusy('Loading the scene', async () => showScene(JSON.parse(await e.target.files[0].text()), true));
document.querySelectorAll('[data-ndir]').forEach(b => (b.onclick = () => v.viewAlong(b.dataset.ndir.split(',').map(Number))));
// ------------------------------------------------------------ tile tools: select and hide single cages

const hideHistory = [];
document.addEventListener('mof:tsel', () => tileRefresh());
export function tileRefresh() {
  v.selectedTiles = S.tsel;
  const any = S.tsel.size > 0, nh = v.opts.hiddenTiles.length;
  ['tSelType', 'tSelClear', 'tIsolate', 'tHide'].forEach(id => ($(id).disabled = !any));
  // the selected tiles with their atoms: needs the structure the tiling was found from
  const atomsOn = v.opts.showAtoms && Array.isArray(v.opts.atomTiles);
  $('tAtoms').disabled = !(any && framesMatch()) && !atomsOn;
  $('tAtoms').textContent = atomsOn && !any ? 'Atoms off' : 'With their atoms';
  $('tAtoms').title = framesMatch() ? (atomsOn && !any ? 'Stop drawing the atoms of the tiles' : 'Show only the selected tiles, see-through, with the framework atoms that build them')
    : 'Needs the structure this tiling was found from (open its CIF, then find the tiling)';
  $('tShowAll').disabled = !nh; $('tShowAll').textContent = nh ? `Show all (${nh} hidden)` : 'Show all';
  $('tUndo').disabled = !hideHistory.length;
  if (any) {
    const kinds = [...new Set([...S.tsel].map(k => sym(v.data.types[v.data.tiles[+k.split('@')[0]].type].symbol)))];
    $('tselinfo').textContent = `${S.tsel.size} selected: ${kinds.join(', ')}`;
  } else $('tselinfo').textContent = 'Click a tile to select it; shift-click to add.';
}
function setHidden(list, what) {
  hideHistory.push([...v.opts.hiddenTiles]);
  S.tsel = new Set();
  withBusy(what, () => { v.selectedTiles = S.tsel; v.set({ hiddenTiles: list }); tileRefresh(); });
}
v.onPickTile = (key, e) => {
  if (S.mode !== 'tiles') return;
  if (key === null) { if (!e.shiftKey) S.tsel.clear(); }
  else if (e.shiftKey) S.tsel.has(key) ? S.tsel.delete(key) : S.tsel.add(key);
  else S.tsel = new Set([key]);
  v.selectedTiles = S.tsel; v.build(false); tileRefresh();
};
$('tSelType').onclick = () => {
  const kinds = new Set([...S.tsel].map(k => v.data.tiles[+k.split('@')[0]].type));
  S.tsel = new Set(v.shownTiles.filter(t => kinds.has(t.tile.type)).map(t => t.key));
  v.selectedTiles = S.tsel; v.build(false); tileRefresh();
};
$('tSelClear').onclick = () => { S.tsel.clear(); v.build(false); tileRefresh(); };
const hideSel = () => S.tsel.size && setHidden([...new Set([...v.opts.hiddenTiles, ...S.tsel])], `Hiding ${S.tsel.size} tile${S.tsel.size > 1 ? 's' : ''}`);
$('tHide').onclick = hideSel;
$('tIsolate').onclick = () => setHidden([...new Set([...v.opts.hiddenTiles, ...v.shownTiles.map(t => t.key).filter(k => !S.tsel.has(k))])], 'Hiding the other tiles');
$('tShowAll').onclick = () => setHidden([], 'Showing every tile');
// one tile (or a few) with the framework atoms that build it: the others hidden, the tiles
// see-through, and atoms only where these tiles are (each tile's faces, widened by atomMargin)
export function tilesWithAtoms(keys) {
  if (!framesMatch()) throw new Error('needs the structure this tiling was found from: open its CIF, then tile()');
  hideHistory.push([...v.opts.hiddenTiles]);
  const keep = new Set(keys);
  return withBusy('Placing the atoms of the tiles', () => {
    v.structure = S.st; v.atomOpts = { ...(v.atomOpts || {}), ...atomOpts() };
    const hidden = [...new Set([...v.opts.hiddenTiles, ...v.shownTiles.map(t => t.key).filter(k => !keep.has(k))])].filter(k => !keep.has(k));
    S.tsel = new Set(); v.selectedTiles = S.tsel;
    v.set({ hiddenTiles: hidden, showAtoms: true, atomTiles: [...keep], tileOpacity: Math.min(v.opts.tileOpacity, 0.35) });
    $('showAtoms').checked = true; syncTiling(); tileRefresh();
    if (!v.lock) v.fitTight();
  });
}
let opacityBefore = 1;
$('tAtoms').onclick = () => {
  if (!S.tsel.size && v.opts.showAtoms) return withBusy('Hiding the atoms', () => { v.set({ showAtoms: false, atomTiles: 'all', tileOpacity: opacityBefore }); syncTiling(); tileRefresh(); });
  // a whole kind selected (say from the shelf): the atoms of many tiles are a tangle, so take
  // the tile of each kind nearest the middle
  let keys = [...S.tsel];
  if (keys.length > 3) {
    const byKind = new Map();
    for (const t of v.shownTiles.filter(t => S.tsel.has(t.key)).sort((a, b) => a.dist - b.dist)) if (!byKind.has(t.tile.type)) byKind.set(t.tile.type, t.key);
    keys = [...byKind.values()];
    toast(`One tile of each selected kind, with its atoms (${keys.length} of the ${S.tsel.size} selected); select tiles in the view to choose others`, 5000);
  }
  opacityBefore = v.opts.tileOpacity;
  tilesWithAtoms(keys);
};
const tileUndo = () => {
  if (!hideHistory.length) return;
  const prev = hideHistory.pop();
  withBusy('Undoing', () => { v.set({ hiddenTiles: prev }); tileRefresh(); });
};
$('tUndo').onclick = tileUndo;
document.addEventListener('keydown', e => {
  if (S.mode !== 'tiles' || e.target.matches('input, select, textarea')) return;
  if (e.key === 'Delete' || e.key === 'Backspace') hideSel();
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); tileUndo(); }
});


// ------------------------------------------------------------ finding the tiling from the page
// When the page is served by tools/server.py (scripts/serve.sh) with Julia installed, the
// engine runs for the open structure (cleaned, as P1); results are cached by the engine.
export const engine = { available: false, julia: null };
fetch('api/engine').then(r => (r.ok ? r.json() : null)).then(j => { if (j?.julia) Object.assign(engine, { available: true, julia: j.julia }); engineUI(); }).catch(() => engineUI());
function engineUI() {
  const st = S.st, unresolved = st?.unresolved || 0;
  const ready = engine.available && st && !unresolved;
  $('computeTiling').disabled = !ready; $('emptyTile').disabled = !ready;
  $('engineHint').textContent = !engine.available ? 'Finding tilings here needs the local server with Julia (scripts/serve.sh after scripts/setup.sh). Or run the engine yourself: julia --project=engine engine/bin/moftiler.jl cif FILE.cif, then Open scene.'
    : !st ? 'Open a CIF in Atoms first.' : unresolved ? `${st.name}: ${unresolved} clean-up decision${unresolved > 1 ? 's' : ''} left (Atoms ▸ Clean up).`
    : `${st.name}: the first time takes from seconds to many minutes for large cells; the result is kept.`;
  $('emptyHint').textContent = $('emptyTile').hidden ? '' : $('engineHint').textContent;
  if ($('emptyTile').hidden) $('emptyHint').innerHTML = 'or look at the <a href="#" id="exampleLink">NU-1301 tiling example</a>.';
  // decisions left: one click to where they are made
  if (!$('emptyTile').hidden && unresolved) {
    $('emptyHint').innerHTML = `${st.name}: ${unresolved} clean-up decision${unresolved > 1 ? 's' : ''} left. <a href="#">Go to Clean up</a>`;
    $('emptyHint').querySelector('a').onclick = e => {
      e.preventDefault();
      document.querySelector('.mode[data-mode="atoms"]').click();
      const b = document.querySelector('.step[data-step="clean"]'); if (!b.classList.contains('open')) b.click();
    };
  }
  const ex = $('exampleLink'); if (ex) ex.onclick = e => { e.preventDefault(); loadExample(); };
}
document.addEventListener('mof:empty', engineUI);
export async function computeTiling() {
  if (!engine.available) throw new Error('the tiling engine is not available here (run scripts/serve.sh with Julia installed)');
  if (!S.st) throw new Error('open a CIF first');
  if (S.st.unresolved) throw new Error('finish the clean-up first (Atoms ▸ Clean up)');
  const name = S.st.name;
  busy(`Finding the natural tiling of ${name}`);
  try {
    const r = await fetch('api/tile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cif: S.st.toCIF(), name }) });
    const { job, error } = await r.json();
    if (error) throw new Error(error);
    for (;;) {
      await new Promise(res => setTimeout(res, 1500));
      const j = await (await fetch(`api/job/${job}`)).json();
      const last = (j.log || []).filter(l => l.trim()).at(-1) || '';
      progress(j.waiting ? 'Waiting for another tiling to finish' : `Finding the tiling: ${Math.round(j.seconds)} s${last ? ' · ' + last.trim().slice(0, 80) : ''}`);
      // remember which open structure this tiling was found from (it shares that structure's frame)
      if (j.state === 'done') { j.result.name = name; Object.defineProperty(j.result, 'fromStructure', { value: S.st, enumerable: false }); showScene(j.result); toast(`${name}: ${j.result.signature}`, 6000); return j.result; }
      if (j.state === 'failed') throw new Error(j.error || (j.log || []).filter(l => l.trim()).slice(-2).join(' ') || 'the engine failed');
    }
  } finally { done(); }
}
const runTiling = () => computeTiling().catch(err => toast('No tiling: ' + err.message, 8000));
$('computeTiling').onclick = runTiling;
$('emptyTile').onclick = runTiling;
