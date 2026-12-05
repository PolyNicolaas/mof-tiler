// Project files: everything needed to reopen a figure later.
import { LOOK, setLook } from '../look.js';
import { Structure } from '../structure.js';
import { Vector3 as THREE_V } from '../vendor/three.module.js';
import { $, S, busy, done, download, fileOut, idle, nextFrame, toast, v } from './core.js';
import { drawCrystal, drawSurface, openSurface } from './crystal.js';
import { fig, figCount, figUI } from './figurePanel.js';
import { imgInfo } from './image.js';
import { saveLabels } from './labels.js';
import { syncLookUI } from './lookPanel.js';
import { setMode, updateEmpty } from './modes.js';
import { atomsAvailability, showScene, syncTiling, tileRefresh } from './tiles.js';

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
    mode: S.mode, viewKind: S.viewKind, ui: uiState(), look: { ...LOOK },
    structure: S.st ? S.st.toData() : null, elementColors: { ...S.elementColors },
    tiling: v.data ? { scene: v.data, opts: { ...v.opts } } : null,
    net: { typeColors: { ...S.nTypeColors } },
    crystal: S.cry ? { name: S.cry.name, labels: S.cry.families.map(f => f.label), mult: S.cry.mult, colors: S.cry.colors, view: S.cry.view || null } : null,
    surface: S.surf && S.viewKind === 'surface' ? { fam: S.surf.fam, termIndex: S.surf.termIndex, view: S.surf.view } : null,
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
  const settle = async () => { await nextFrame(); while (S.busyDepth > 1) await new Promise(r => setTimeout(r, 50)); await nextFrame(); };
  try {
    setLook(p.look || {}); syncLookUI();
    setUiState(p.ui || {});
    // structure (with its edit history, so undo still works)
    S.st = p.structure ? Structure.fromData(p.structure) : null;
    S.elementColors = p.elementColors || {}; S.sel = new Set();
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
    S.nTypeColors = p.net?.typeColors || {};
    atomsAvailability?.();
    // mode; Crystal recomputes the faces, then takes the saved rates and colours
    setMode(p.mode || 'atoms');
    await settle();
    if (p.mode === 'crystal' && p.crystal) {
      for (let k = 0; k < 600 && !S.cry?.shape; k++) await new Promise(r => setTimeout(r, 100));
      if (S.cry) {
        p.crystal.labels.forEach((lab, j) => {
          const i = S.cry.families.findIndex(f => f.label === lab);
          if (i >= 0) { S.cry.mult[i] = p.crystal.mult[j]; S.cry.colors[i] = p.crystal.colors[j]; }
        });
        S.cry.view = p.crystal.view || undefined;
        $('families').dataset.key = ''; drawCrystal(false);
        if (p.surface) {
          openSurface(p.surface.fam); await settle();
          S.surf.termIndex = p.surface.termIndex; $('sfTerm').value = p.surface.termIndex; S.surf.view = p.surface.view; drawSurface(false);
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
const projectName = () => (S.st?.name || v.data?.name || S.cry?.name || 'figure') + '.moftiler.json';
$('mSaveProject').onclick = () => { $('fileMenu').open = false; download(JSON.stringify(projectData()), projectName(), 'application/json'); toast(`Saved ${projectName()}`); };
$('mOpenProject').onclick = () => { $('fileMenu').open = false; $('projFile').click(); };
$('projFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await openProject(await f.text()); } catch (err) { toast('Could not open: ' + err.message, 6000); } e.target.value = ''; };
export const apiProject = {
  save: async () => fileOut({ name: projectName(), type: 'application/json', data: JSON.stringify(projectData()) }),
  data: () => projectData(),
  async open(p) { if (typeof p === 'string' && !p.trim().startsWith('{')) p = await (await fetch(p)).text(); await openProject(p); await idle(); return window.mofTilerAPI.state(); },
};
