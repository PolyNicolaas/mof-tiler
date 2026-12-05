// Start-up: address options (?cif=, ?scene=, ?panel=) used by tests and links.
import { draw, loadCifText } from './atoms.js';
import { S, v } from './core.js';
import { openPanel, setMode, updateEmpty } from './modes.js';
import { drawNets, showScene, tileRefresh } from './tiles.js';

// ------------------------------------------------------------ start (address options used by tests and the agent)
updateEmpty();
const qs = new URLSearchParams(location.search);
if (qs.get('scene')) fetch(qs.get('scene')).then(r => r.json()).then(showScene);
if (qs.get('cif')) fetch(qs.get('cif')).then(r => r.text()).then(async t => {
  await loadCifText(t, qs.get('cif').split('/').pop());
  if (qs.get('panel')) { S.openStep = null; openPanel(qs.get('panel')); }
});
window.mofTilerUI = {
  drawNets, pickVertex: (i, side = 'crystal') => v.onPickVertex(i, side),
  selectTiles: keys => { S.tsel = new Set(keys); v.selectedTiles = S.tsel; v.build(false); tileRefresh(); },
  get shownTiles() { return v.shownTiles.map(t => t.key); },
  get structure() { return S.st; }, get busy() { return S.busyDepth > 0; }, draw, openPanel, setMode, showScene,
  setSelection: s => { S.sel = new Set(s); draw(false); },
};
