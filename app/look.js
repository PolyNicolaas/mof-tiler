// The look of every drawing: surface finish (sheen), lighting, background, outlines and
// palettes. One shared object, so atoms, nets, tiles and crystals match on a slide.
import * as THREE from './vendor/three.module.js';

// Finishes. roughness: blur of reflections; clearcoat: a glossy varnish layer on top;
// env: strength of the studio reflections; metalness: tinted (metal-like) reflections;
// flat: no shading at all (schematic look, colour exactly as chosen).
export const FINISHES = {
  glossy:   { roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.10, env: 0.6, metalness: 0, flat: false },
  satin:    { roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.35, env: 0.45, metalness: 0, flat: false },
  matte:    { roughness: 0.95, clearcoat: 0.0, clearcoatRoughness: 0.5, env: 0.15, metalness: 0, flat: false },
  plastic:  { roughness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.05, env: 0.85, metalness: 0, flat: false },
  metallic: { roughness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.15, env: 1.0, metalness: 0.65, flat: false },
  // tiling posters: strongly metallic, so reflections take the surface's own colour; no varnish
  poster:   { roughness: 0.45, clearcoat: 0.0, clearcoatRoughness: 0.3, env: 0.6, metalness: 1.0, flat: false },
  flat:     { roughness: 1, clearcoat: 0, clearcoatRoughness: 0.5, env: 0, metalness: 0, flat: true },
};

export const BACKGROUNDS = {
  white:  { background: '#ffffff', transparent: false, text: '#111111' },
  transparent: { background: '#ffffff', transparent: true, text: '#111111' },
  light:  { background: '#f2f4f7', transparent: false, text: '#111111' },
  slide:  { background: '#14181f', transparent: false, text: '#f2f4f7' },
  black:  { background: '#000000', transparent: false, text: '#ffffff' },
};

// Categorical palettes for tile types, net vertex types and crystal face families.
export const PALETTES = {
  classic: ['#2e9e45', '#f2e400', '#4b4b4b', '#c8102e', '#1f5fbf', '#ff8c00', '#8e44ad', '#00a6a6', '#e377c2', '#8c564b', '#bcbd22', '#7f7f7f'],
  okabeIto: ['#0072B2', '#E69F00', '#009E73', '#D55E00', '#56B4E9', '#CC79A7', '#F0E442', '#000000', '#999999'],
  pastel: ['#8ecae6', '#ffb4a2', '#b5e48c', '#cdb4db', '#ffd166', '#a3c4bc', '#f4acb7', '#bde0fe', '#e9c46a'],
  bold: ['#d62828', '#003049', '#f77f00', '#2a9d8f', '#6a4c93', '#fcbf49', '#1982c4', '#8ac926'],
  ocean: ['#03045e', '#0077b6', '#00b4d8', '#90e0ef', '#caf0f8', '#48cae4', '#023e8a', '#0096c7'],
  earth: ['#606c38', '#bc6c25', '#dda15e', '#283618', '#9c6644', '#7f5539', '#b08968', '#e6ccb2'],
  // saturated, poster-like (indigo, gold, green, magenta, ...), for rounded metallic tiles
  poster: ['#34309a', '#c98b1c', '#3f9a32', '#9a2f93', '#d8661e', '#2f7fc4', '#b8b23a', '#6d3fb0'],
  grey:   ['#3a3a3a', '#6b6b6b', '#9a9a9a', '#c4c4c4', '#e0e0e0', '#505050', '#828282', '#b0b0b0'],
};
// Default colours of the other categorical things the app colours
export const FACE_COLORS = ['#4e8fd6', '#e0a526', '#4caf6e', '#d9534f', '#8e6cc2', '#3bb3b3', '#e377c2', '#8c6d4f', '#9aa83a', '#7f7f7f', '#ff8c3a', '#5a7bb5'];
export const NET_TYPE_COLORS = ['#1f5fbf', '#e8590c', '#2e9e45', '#8e44ad', '#c8102e', '#00a6a6', '#b58900', '#5c5c5c'];
// windows between cages (apertures.js): darker and warmer than the pores, to read as rims
export const APERTURE_COLORS = ['#d1495b', '#2e86ab', '#8e5ea2', '#e07a1f', '#3c9d5d', '#6b7a8f'];
export const PORE_COLORS = ['#f5b700', '#3fa7f5', '#7cc95b', '#ef7b7b', '#b68cf0', '#5cd1c4'];
export const PALETTE_NAMES = { classic: 'Classic (3dt-like)', okabeIto: 'Colour-blind safe (Okabe–Ito)', pastel: 'Pastel', bold: 'Bold', ocean: 'Ocean', earth: 'Earth', grey: 'Greys' };

export const LOOK_DEFAULTS = {
  finish: 'glossy', ...FINISHES.glossy,
  key: 1.4,             // key light (moves with the camera)
  fill: 0.25,           // ambient fill
  lightDir: [0.4, 0.6, 1],
  bg: 'white', background: '#ffffff', transparent: false, text: '#111111',
  outline: '#111111',   // outlines of tiles and crystals
  cellLines: '#666666', // unit-cell box
  palette: 'classic',
  fog: 0,               // depth cueing: far parts fade to the background (0-1)
  ao: 0,                // ambient occlusion: shade crevices and contacts (0-1)
  shadows: 0,           // shadows cast by the key light (0-1)
};

export const LOOK = { ...LOOK_DEFAULTS };
const listeners = new Set();
export function onLook(fn) { listeners.add(fn); }
export function setLook(changes) {
  if (changes.finish && FINISHES[changes.finish]) Object.assign(LOOK, FINISHES[changes.finish]);
  if (changes.bg && BACKGROUNDS[changes.bg]) Object.assign(LOOK, BACKGROUNDS[changes.bg]);
  Object.assign(LOOK, changes);
  try { localStorage.setItem('mofTiler.look', JSON.stringify(LOOK)); } catch {}
  for (const fn of listeners) fn(LOOK);
}
export function restoreLook() {
  try { const s = JSON.parse(localStorage.getItem('mofTiler.look') || 'null'); if (s) Object.assign(LOOK, s); } catch {}
}

// A surface in the current look. extra: { transparent, opacity, side, flatShading, polygonOffset }
export function surface(color, extra = {}) {
  const L = LOOK;
  const fade = extra.opacity != null && extra.opacity < 0.999;
  const common = {
    color, side: extra.side ?? THREE.FrontSide, flatShading: !!extra.flatShading,
    transparent: fade, opacity: extra.opacity ?? 1, depthWrite: !fade,
  };
  if (extra.polygonOffset) Object.assign(common, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  if (L.flat) return new THREE.MeshBasicMaterial(common);
  // a see-through surface keeps its reflections at full strength (they are added, not blended),
  // so a glossy film turns into white streaks: scale its shine with its opacity
  // shine (0-1) turns the varnish and reflections down: a large flat face (a crystal face) at a
  // glancing angle otherwise mirrors the white room and turns grey
  const k = (fade ? common.opacity : 1) * (extra.shine ?? 1);
  return new THREE.MeshPhysicalMaterial({ ...common, roughness: L.roughness, metalness: L.metalness,
    clearcoat: L.clearcoat * k, clearcoatRoughness: L.clearcoatRoughness, envMapIntensity: L.env * k, specularIntensity: fade ? Math.max(0.15, k) : 1 });
}

// Lights, reflections and background of a viewer in the current look.
export function applyLighting(v) {
  const L = LOOK;
  v.headlight.intensity = L.key;
  v.headlight.position.set(...L.lightDir);
  v.ambient.intensity = L.fill;
  v.scene.environment = L.env > 0 && !L.flat ? v.envMap : null;
  if (v.scene2) v.scene2.environment = v.scene.environment;
  v.renderer.setClearColor(L.background, L.transparent ? 0 : 1);
  if (v.hl2) { v.hl2.intensity = L.key; v.hl2.position.set(...L.lightDir); }
  if (v.ambient2) v.ambient2.intensity = L.fill;
}

export function paletteColors(n, name = LOOK.palette) {
  const p = PALETTES[name] || PALETTES.classic;
  return Array.from({ length: n }, (_, i) => p[i % p.length]);
}
