// The Look step: finish, lighting, depth cues, background, lines and palettes.
import { LOOK, LOOK_DEFAULTS, PALETTES, PALETTE_NAMES, onLook, paletteColors, setLook } from '../look.js';
import { draw } from './atoms.js';
import { $, S, download, toast, v } from './core.js';
import { drawCrystal, drawSurface } from './crystal.js';
import { drawNets } from './tiles.js';

// ------------------------------------------------------------ look: colours, sheen, lighting
export function redraw() {
  if (S.mode === 'atoms') { if (S.st) draw(false); }
  else if (S.mode === 'net') { if (v.data?.nets) drawNets(false); }
  else if (S.mode === 'crystal') { if (S.viewKind === 'surface' && S.surf) drawSurface(false); else if (S.cry) drawCrystal(false); }
  else if (v.data) v.build(false);
}
onLook(() => redraw());
const LOOK_SLIDERS = { lkRough: 'roughness', lkCoat: 'clearcoat', lkEnv: 'env', lkMetal: 'metalness', lkKey: 'key', lkFill: 'fill', lkFog: 'fog', lkAO: 'ao', lkShadow: 'shadows' };
export function syncLookUI() {
  document.querySelectorAll('input[name=finish]').forEach(r => (r.checked = r.value === LOOK.finish));
  document.querySelectorAll('input[name=bg]').forEach(r => (r.checked = r.value === LOOK.bg));
  for (const [id, k] of Object.entries(LOOK_SLIDERS)) $(id).value = LOOK[k] ?? 0;
  $('lkDir').value = LOOK.lightDir.join(',');
  $('lkBg').value = LOOK.background;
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
  if (S.mode === 'tiles' && v.data) {
    v.opts.colors = paletteColors(v.data.types.length, name);
    $('types').querySelectorAll('input[type=color]').forEach((inp, i) => (inp.value = v.opts.colors[i]));
    v.build(false);
  } else if (S.mode === 'net' && v.data?.nets) {
    const types = [...new Set(v.data.nets.crystal.types || [])];
    const cols = paletteColors(types.length, name);
    for (const k of Object.keys(S.nTypeColors)) delete S.nTypeColors[k];
    types.forEach((t, i) => (S.nTypeColors[t] = cols[i]));
    document.querySelectorAll('#ntypes input[type=color]').forEach((inp, i) => types[i] !== undefined && (inp.value = cols[i]));
    drawNets(false);
  } else if (S.mode === 'crystal' && S.cry) {
    S.cry.colors = paletteColors(S.cry.families.length, name);
    $('families').dataset.key = ''; drawCrystal(false);
  } else toast('Atoms are coloured by element (Colours step); palettes recolour tiles, net vertex types and crystal faces.', 5000);
};
$('lkSave').onclick = () => download(JSON.stringify({ look: { ...LOOK } }, null, 2), 'look.json', 'application/json');
$('lkLoad').onchange = async e => { const o = JSON.parse(await e.target.files[0].text()); setLook(o.look || o); syncLookUI(); };
$('lkReset').onclick = () => { setLook({ ...LOOK_DEFAULTS }); syncLookUI(); };
$('grBrick').oninput = () => { $('grBlockCol').value = 'one'; if (S.growth) { S.growth.o.cellColor = $('grBrick').value; S.growth.o.blockColor = 'one'; } };
syncLookUI();
