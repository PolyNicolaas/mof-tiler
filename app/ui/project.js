// Project files: everything needed to reopen a picture later.
import { LOOK, setLook } from '../look.js';
import { Structure } from '../structure.js';
import { Vector3 as THREE_V } from '../vendor/three.module.js';
import { $, S, busy, done, download, fileOut, idle, nextFrame, toast, v } from './core.js';
import { drawCrystal, drawSurface, openSurface } from './crystal.js';
import { imgInfo } from './image.js';
import { saveLabels } from './labels.js';
import { syncLookUI } from './lookPanel.js';
import { applyCamera, cameraNow, setMode, updateEmpty } from './modes.js';
import { apiPores } from './atoms.js';
import { apertureSettings, apiApertures } from './apertures.js';
import { atomsAvailability, showScene, syncTiling, tileRefresh } from './tiles.js';

// ------------------------------------------------------------ project files
// One file with everything needed to reopen a picture later: the structure with its clean-up
// history, the tiling, every setting in the panels and menus, the look, the camera, the crystal
// rates, and the surface being shown.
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
    structure: S.st ? S.st.toData() : null, elementColors: { ...S.elementColors }, elementSizes: { ...S.elementSizes },
    tiling: v.data ? { scene: v.data, opts: { ...v.opts } } : null,
    net: { typeColors: { ...S.nTypeColors } },
    crystal: S.cry ? { name: S.cry.name, labels: S.cry.families.map(f => f.label), mult: S.cry.mult, colors: S.cry.colors, view: S.cry.view || null } : null,
    surface: S.surf && S.viewKind === 'surface' ? { fam: S.surf.fam, termIndex: S.surf.termIndex, view: S.surf.view } : null,
    // what is drawn on top: pores and windows with their colours and hidden kinds, hidden elements
    pores: { show: $('poShow').checked, opacity: +$('poOp').value, size: +$('poSize').value, colors: S.poreColors, hidden: [...S.poreHidden] },
    apertures: apertureSettings(), hiddenElements: [...S.hiddenElements],
    cameras: { ...S.cams, [S.mode]: cameraNow() },
    camera: { position: c.position.toArray(), target: t.toArray(), fov: c.fov, zoom: c.zoom, ortho: c.ortho,
      lock: v.lock ? { dir: v.lock.dir.toArray(), height: v.lock.height } : null },
  };
}
async function openProject(p) {
  if (typeof p === 'string') p = JSON.parse(p);
  if (p.format !== PROJECT_FORMAT) throw new Error('not a mof-tiler project file');
  busy('Opening the project');
  S.idleFloor = 1;       // the steps below wait for their own work, not for this badge
  // wait for the work this starts (our own busy badge stays up)
  const settle = async () => { await nextFrame(); while (S.busyDepth > 1) await new Promise(r => setTimeout(r, 50)); await nextFrame(); };
  try {
    setLook(p.look || {}); syncLookUI();
    setUiState(p.ui || {});
    // structure (with its edit history, so undo still works)
    S.st = p.structure ? Structure.fromData(p.structure) : null;
    S.elementColors = p.elementColors || {}; S.elementSizes = p.elementSizes || {}; S.sel = new Set();
    S.hiddenElements = new Set(p.hiddenElements || []);
    S.cams = {}; S.restoreCams = p.cameras ? { ...p.cameras } : null;
    // pores: found again (they are not stored), with their colours and hidden kinds
    if (S.st && p.pores) {
      $('poShow').checked = false;
      await apiPores({ compute: !!p.pores.show, show: !!p.pores.show, opacity: p.pores.opacity, size: p.pores.size ?? 1, colors: p.pores.colors || undefined, hidden: p.pores.hidden || [] });
    }
    // tiling: the scene, then its options (colours, hidden tiles, cluster)
    if (p.tiling) {
      // a tiling in the crystal frame saved with a structure was found from it
      if (S.st && p.tiling.scene.frame === 'crystal') Object.defineProperty(p.tiling.scene, 'fromStructure', { value: S.st, enumerable: false });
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
    // windows between cages, measured again, with their colours and hidden kinds (Tiles mode)
    if (p.apertures?.show && v.data && S.st) { setMode('tiles'); await settle(); await apiApertures(p.apertures); }
    // the crystal's rates, colours and surface wait for Crystal to open (now, or later)
    S.pendingCrystal = p.crystal ? { crystal: p.crystal, surface: p.surface } : null;
    // mode; Crystal recomputes the faces, then takes the saved rates and colours
    setMode(p.mode || 'atoms');
    await settle();
    if (p.mode === 'crystal' && p.crystal) {
      S.pendingCrystal = null;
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
    // camera, projection and lock (the mode's own camera when the project has one per mode)
    const cam = p.cameras?.[p.mode] ? { ...p.camera, ...p.cameras[p.mode] } : p.camera;
    if (S.restoreCams) delete S.restoreCams[p.mode];
    if (cam) {
      $('vOrtho').checked = !!cam.ortho; v.camera.zoom = 1; v.setOrtho(!!cam.ortho);
      v.camera.position.fromArray(cam.position); v.controls.target.fromArray(cam.target);
      v.camera.fov = cam.fov; v.camera.zoom = cam.zoom || 1; if (cam.up) v.camera.up.fromArray(cam.up); v.camera.updateProjectionMatrix(); v.controls.update();
      v.lock = cam.lock ? { dir: new THREE_V(...cam.lock.dir), height: cam.lock.height } : null; $('vLock').checked = !!cam.lock;
      if (v.split) v.followCamera();
      v.render();
    }
    saveLabels(); imgInfo(); updateEmpty();
    toast(`Opened the project (saved ${new Date(p.saved).toLocaleString()})`, 4000);
  } finally { S.idleFloor = 0; done(); }
}
const projectName = () => (S.st?.name || v.data?.name || S.cry?.name || 'picture') + '.moftiler.json';
$('mSaveProject').onclick = () => { $('fileMenu').open = false; download(JSON.stringify(projectData()), projectName(), 'application/json'); toast(`Saved ${projectName()}`); };
$('mOpenProject').onclick = () => { $('fileMenu').open = false; $('projFile').click(); };
$('projFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await openProject(await f.text()); } catch (err) { toast('Could not open: ' + err.message, 6000); } e.target.value = ''; };
export const apiProject = {
  save: async () => fileOut({ name: projectName(), type: 'application/json', data: JSON.stringify(projectData()) }),
  data: () => projectData(),
  async open(p) { if (typeof p === 'string' && !p.trim().startsWith('{')) p = await (await fetch(p)).text(); await openProject(p); await idle(); return window.mofTilerAPI.state(); },
};
