// Tiles mode: the shelf on the right. One card per kind of tile, with its picture, symbol and how
// many there are; clicking a card selects every shown tile of that kind (shift-click adds), and
// "One of each" packs one tile of every kind into one connected piece. The selection works with
// the tile tools below the view: show only these, hide, and show them with their framework atoms.
import * as THREE from '../vendor/three.module.js';
import { LOOK, onLook, surface } from '../look.js';
import { tileFaces, tileSize } from '../tileMesh.js';
import { $, S, v, withBusy } from './core.js';
import { scheduleLabels } from './labels.js';

const THUMB = 88;            // CSS pixels
let thumbs = [], thumbKey = '';

// '[4^6.6^8]' -> 4<sup>6</sup>.6<sup>8</sup> inside brackets
export const symbolHTML = s => String(s).replace(/(\d+)\^(\d+)/g, '$1<sup>$2</sup>');

// pictures of one tile of each kind, drawn with the viewer's renderer in a corner of its own
// canvas (same lighting, finish and colours) and copied out before the view is drawn again
function renderThumbs() {
  const d = v.data; if (!d) return [];
  const r = v.renderer, pr = r.getPixelRatio(), px = Math.round(THUMB * pr), H = r.domElement.height;
  if (r.domElement.width < px || H < px) return [];
  const scene = new THREE.Scene();
  scene.environment = LOOK.env > 0 && !LOOK.flat ? v.envMap : null;
  scene.add(new THREE.AmbientLight(0xffffff, LOOK.fill));
  const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 1e5);
  const hl = new THREE.DirectionalLight(0xffffff, LOOK.key); hl.position.set(...LOOK.lightDir); cam.add(hl); scene.add(cam);
  const oldClear = r.getClearColor(new THREE.Color()), oldA = r.getClearAlpha(), oldPlanes = r.clippingPlanes;
  r.clippingPlanes = [];
  r.setScissorTest(true); r.setViewport(0, 0, THUMB, THUMB); r.setScissor(0, 0, THUMB, THUMB);
  r.setClearColor(0xffffff, 0);
  // the same direction for every kind, a little from above, as the cluster starts
  const dir = new THREE.Vector3(0.5, 0.4, 1).normalize();
  const out = d.types.map((ty, i) => {
    const tile = d.tiles.find(t => t.type === i); if (!tile) return null;
    const { c, pos, nrm, seg } = tileFaces(tile, new THREE.Vector3(), 1, v.opts.bulge, v.opts.bevel || 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    const mesh = new THREE.Mesh(g, surface(v.opts.colors[i] || '#cccccc', { side: THREE.DoubleSide, polygonOffset: true }));
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: LOOK.outline }));
    scene.add(mesh, lines);
    const R = tileSize(tile) * (1 + v.opts.bulge * 0.3);
    cam.position.copy(c).addScaledVector(dir, R / Math.tan(13 * Math.PI / 180) * 1.08); cam.lookAt(c); cam.near = R * 0.1; cam.far = R * 20; cam.updateProjectionMatrix();
    r.clear(); r.render(scene, cam);
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    cv.getContext('2d').drawImage(r.domElement, 0, H - px, px, px, 0, 0, px, px);
    scene.remove(mesh, lines); g.dispose(); lg.dispose(); mesh.material.dispose(); lines.material.dispose();
    return cv.toDataURL('image/png');
  });
  r.setScissorTest(false); r.setClearColor(oldClear, oldA); r.clippingPlanes = oldPlanes;
  const w = r.domElement.width / pr, h = H / pr; r.setViewport(0, 0, w, h);
  v.render();
  return out;
}

// how many of each kind are shown now
const shownCounts = () => { const n = new Map(); for (const t of v.shownTiles || []) n.set(t.tile.type, (n.get(t.tile.type) || 0) + 1); return n; };

export function shelfRefresh({ pictures = false } = {}) {
  const sh = $('shelf'), d = v.data;
  const on = !!d && S.mode === 'tiles' && !S.shelfClosed;
  sh.hidden = !on; $('shelfTab').hidden = !(d && S.mode === 'tiles' && S.shelfClosed);
  document.body.classList.toggle('shelf-on', on);
  coverRight();
  if (!on) return;
  // the pictures follow the tiling, the colours, the bulge and the look
  const key = [d.name, d.signature, d.tiles.length, (v.opts.colors || []).join(), v.opts.bulge, LOOK.finish, LOOK.outline, LOOK.env, LOOK.key, LOOK.fill].join('|');
  if (pictures || key !== thumbKey) { thumbs = renderThumbs(); thumbKey = key; }
  const counts = shownCounts(), sel = selectedKinds();
  $('shelfList').innerHTML = d.types.map((ty, i) => {
    const hidden = v.opts.hidden.includes(i);
    return `<button class="tcard${sel.has(i) ? ' on' : ''}${hidden ? ' off' : ''}" data-kind="${i}" title="Select every shown ${ty.symbol} tile (shift-click: add to the selection)">` +
      (thumbs[i] ? `<img alt="" src="${thumbs[i]}" width="${THUMB}" height="${THUMB}">` : '<span class="noimg"></span>') +
      `<span class="tsym"><i style="background:${v.opts.colors[i]}"></i><span>${symbolHTML(ty.symbol)}</span></span>` +
      `<span class="tcount">${ty.count != null ? `${ty.count} per cell · ` : ''}${hidden ? 'hidden' : `${counts.get(i) || 0} shown`}</span></button>`;
  }).join('');
  $('shelfList').querySelectorAll('.tcard').forEach(b => (b.onclick = e => selectKind(+b.dataset.kind, e.shiftKey)));
  $('packBtn').classList.toggle('on', !!v.opts.pack);
  $('packBtn').textContent = v.opts.pack ? 'Back to the cluster' : 'One of each, packed';
  const miss = v.opts.pack ? (v.packMissing || []) : [];
  $('packInfo').innerHTML = v.opts.pack
    ? `${(v.shownTiles || []).length} tiles: one of each kind${(v.shownTiles || []).length > d.types.length - v.opts.hidden.length ? ', with the ones that join them' : ''}, face to face.` +
      (miss.length ? ` <span style="color:var(--warn)">Not reached: ${miss.map(i => symbolHTML(d.types[i].symbol)).join(', ')}.</span>` : '')
    : 'One tile of every kind, joined face to face, to see how they pack.';
}
const selectedKinds = () => new Set([...S.tsel].map(k => v.data.tiles[+k.split('@')[0]]?.type));
// select every shown tile of one kind (add: keep what is selected)
function selectKind(i, add) {
  const keys = (v.shownTiles || []).filter(t => t.tile.type === i).map(t => t.key);
  S.tsel = new Set(add ? [...S.tsel, ...keys] : keys);
  v.selectedTiles = S.tsel; v.build(false);
  document.dispatchEvent(new Event('mof:tsel'));
}
// keep the drawing clear of the shelf (as it is of the panel on the left)
function coverRight() {
  const sh = $('shelf');
  v.setCoveredRight(sh.hidden ? 0 : sh.getBoundingClientRect().width + 12);
  scheduleLabels();
}
$('shelfX').onclick = () => { S.shelfClosed = true; shelfRefresh(); };
$('shelfTab').onclick = () => { S.shelfClosed = false; shelfRefresh({ pictures: true }); };
export function setPack(on) {
  return withBusy(on ? 'Packing one tile of each kind' : 'Building the cluster', () => {
    S.tsel = new Set(); v.selectedTiles = S.tsel;
    v.set({ pack: !!on });
    if (!v.lock) v.fitTight();
    document.dispatchEvent(new Event('mof:tsel'));
    shelfRefresh();
  });
}
$('packBtn').onclick = () => setPack(!v.opts.pack);
onLook(() => { if (!$('shelf').hidden) requestAnimationFrame(() => shelfRefresh()); });
new ResizeObserver(() => coverRight()).observe($('shelf'));
// after every change to the cluster (and on entering or leaving Tiles mode)
v.onBuilt = () => shelfRefresh();
new MutationObserver(() => shelfRefresh()).observe(document.body, { attributes: true, attributeFilter: ['data-mode'] });
